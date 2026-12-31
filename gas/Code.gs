/**
 * ancestry-tree — Google Apps Script (GAS) Middleware API
 *
 * 正本 DB: Google スプレッドシートの `一覧` シート（ヘッダ 5 行目 B5:Q5）
 * デプロイ設定: ウェブアプリ / 実行ユーザー: 自分 / アクセス権: 全員
 *
 * 【スクリプトプロパティ（任意）】
 * - SPREADSHEET_ID: スプレッドシートに紐づけないスタンドアロン運用時に指定
 * - EDIT_TOKEN:     編集・追加API (doPost) を許可するための合言葉（未設定時は完全閲覧専用）
 */

var DEFAULT_SPREADSHEET_ID = "";

var COLUMN_MAP = {
  sheetName: "一覧",
  headerRow: 5, // 1-indexed
  id: "＃",
  groupCode: "グループ",
  generationLevels: ["1世代", "2世代", "3世代", "4世代"],
  generation: "世代",
  lastName: "氏",
  firstName: "名",
  fullName: "Concatinate",
  branch: "2世代",
  birthYear: "生まれ年",
  age: "年齢",
  masterFlag: "マスタF",
};

var IGNORED_COLUMNS = {
  "属性": true,
  "お年玉金額": true,
};

var FORMULA_COLUMNS = {
  "＃": true,
  "グループ": true,
  "年齢": true,
  "Concatinate": true,
};

function getTargetSpreadsheet_() {
  // 1. Prefer container-bound spreadsheet when opened via「拡張機能 > Apps Script」
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  // 2. Fallback to Script Property or default ID
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("SPREADSHEET_ID") || DEFAULT_SPREADSHEET_ID;
  try {
    return SpreadsheetApp.openById(id);
  } catch (err) {
    throw new Error(
      "スプレッドシート (ID: " +
        id +
        ") を開けませんでした。Excel (.xlsx) 形式のままの場合は、" +
        "Google スプレッドシートの「ファイル > Google スプレッドシートとして保存」で変換してから、" +
        "そのスプレッドシートの「拡張機能 > Apps Script」からデプロイしてください。詳細: " +
        err.message
    );
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function hasEditTokenConfigured_() {
  var token = PropertiesService.getScriptProperties().getProperty("EDIT_TOKEN");
  return Boolean(token && String(token).trim().length > 0);
}

function normalizeCellValue_(val) {
  if (val === "" || val === null || val === undefined) return null;
  if (typeof val === "string") {
    var t = val.trim();
    return t.length === 0 ? null : t;
  }
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (Object.prototype.toString.call(val) === "[object Date]") {
    return Utilities.formatDate(val, "Asia/Tokyo", "yyyy-MM-dd");
  }
  return String(val);
}

function parseIntOrNull_(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "number" && isFinite(val)) return Math.floor(val);
  if (typeof val === "string") {
    var t = val.trim();
    if (/^\d+$/.test(t)) return parseInt(t, 10);
  }
  return null;
}

function parseGenerationNumber_(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "number" && isFinite(val)) return Math.floor(val);
  if (typeof val === "string") {
    var m = val.match(/(\d+)/);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

function extractLevels_(meta, groupCode) {
  var nums = [];
  var allPresent = true;
  for (var i = 0; i < COLUMN_MAP.generationLevels.length; i++) {
    var n = parseIntOrNull_(meta[COLUMN_MAP.generationLevels[i]]);
    if (n === null) {
      allPresent = false;
      break;
    }
    nums.push(n);
  }
  if (allPresent) return nums;
  if (groupCode && /^\d{4}$/.test(groupCode)) {
    return groupCode.split("").map(function (c) {
      return parseInt(c, 10);
    });
  }
  return null;
}

function getEffectiveDepth_(levels) {
  for (var i = levels.length - 1; i >= 0; i--) {
    if (levels[i] > 0) return i + 1;
  }
  return 0;
}

function getParentLevels_(levels) {
  var depth = getEffectiveDepth_(levels);
  if (depth <= 1) return null;
  var copy = levels.slice();
  copy[depth - 1] = 0;
  return copy;
}

function detectHeaderRowIndex_(values) {
  var expectedIdx = COLUMN_MAP.headerRow - 1;
  function matchesRow(r) {
    if (!values[r]) return false;
    var set = {};
    for (var c = 0; c < values[r].length; c++) {
      var v = normalizeCellValue_(values[r][c]);
      if (typeof v === "string") set[v] = true;
    }
    return (
      Boolean(set[COLUMN_MAP.lastName]) &&
      Boolean(set[COLUMN_MAP.firstName]) &&
      Boolean(set[COLUMN_MAP.groupCode] || set[COLUMN_MAP.generation])
    );
  }

  if (expectedIdx < values.length && matchesRow(expectedIdx)) {
    return { index: expectedIdx, shifted: false };
  }
  var maxScan = Math.min(values.length, 15);
  for (var r = 0; r < maxScan; r++) {
    if (matchesRow(r)) return { index: r, shifted: true };
  }
  return { index: expectedIdx, shifted: false };
}

function buildMembersPayload_() {
  var ss = getTargetSpreadsheet_();
  var sheet = ss.getSheetByName(COLUMN_MAP.sheetName);
  if (!sheet) {
    throw new Error("シート「" + COLUMN_MAP.sheetName + "」が見つかりません。");
  }

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < COLUMN_MAP.headerRow || lastCol === 0) {
    return {
      headers: [],
      members: [],
      edges: [],
      warnings: [],
      lastSyncedAt: new Date().toISOString(),
      canEdit: hasEditTokenConfigured_(),
    };
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headerInfo = detectHeaderRowIndex_(values);
  var headerRowIdx = headerInfo.index;

  var warnings = [];
  if (headerInfo.shifted) {
    warnings.push({
      row: headerRowIdx + 1,
      code: "HEADER_ROW_SHIFTED",
      message:
        "ヘッダ行が想定行(" +
        COLUMN_MAP.headerRow +
        ")ではなく " +
        (headerRowIdx + 1) +
        " 行目で検出されました",
    });
  }

  var headers = [];
  var headerColMap = {};
  var headerRowArr = values[headerRowIdx] || [];
  for (var c = 0; c < headerRowArr.length; c++) {
    var hVal = normalizeCellValue_(headerRowArr[c]);
    if (hVal !== null) {
      var hName = String(hVal).trim();
      if (IGNORED_COLUMNS[hName]) continue;
      headers.push(hName);
      headerColMap[hName] = c;
    }
  }

  var parsedRows = [];
  var usedIds = {};
  var rowById = {};

  for (var r = headerRowIdx + 1; r < values.length; r++) {
    var excelRow = r + 1;
    var rowArr = values[r];
    var meta = {};

    for (var hi = 0; hi < headers.length; hi++) {
      var hKey = headers[hi];
      meta[hKey] = normalizeCellValue_(rowArr[headerColMap[hKey]]);
    }

    var lastName = meta[COLUMN_MAP.lastName];
    var firstName = meta[COLUMN_MAP.firstName];
    var concatName = meta[COLUMN_MAP.fullName];
    var rawGroupCode =
      meta[COLUMN_MAP.groupCode] !== null && meta[COLUMN_MAP.groupCode] !== undefined
        ? String(meta[COLUMN_MAP.groupCode]).trim()
        : null;
    var levels = extractLevels_(meta, rawGroupCode);

    var hasIdentity =
      lastName !== null ||
      firstName !== null ||
      concatName !== null ||
      rawGroupCode !== null ||
      levels !== null;

    if (!hasIdentity) {
      warnings.push({
        row: excelRow,
        code: "BLANK_ROW",
        message: excelRow + "行目は未入力行（テンプレート行）のためスキップしました",
      });
      continue;
    }

    var rawId = meta[COLUMN_MAP.id];
    var id =
      rawId !== null && rawId !== undefined && String(rawId).trim() !== ""
        ? String(rawId).trim()
        : "row-" + excelRow;

    if (rawId === null || rawId === undefined) {
      warnings.push({
        row: excelRow,
        code: "MISSING_ID",
        message: excelRow + "行目の「" + COLUMN_MAP.id + "」が空のため一時ID(" + id + ")を割り当てました",
      });
    }

    if (usedIds[id]) {
      var dedupId = id + "__row" + excelRow;
      warnings.push({
        row: excelRow,
        code: "DUPLICATE_ID",
        message: excelRow + "行目のID「" + id + "」が重複しているため「" + dedupId + "」として読み込みました",
      });
      id = dedupId;
    }
    usedIds[id] = true;
    rowById[id] = excelRow;

    var nameParts = [];
    if (lastName !== null && lastName !== undefined && String(lastName).trim() !== "") {
      nameParts.push(String(lastName).trim());
    }
    if (firstName !== null && firstName !== undefined && String(firstName).trim() !== "") {
      nameParts.push(String(firstName).trim());
    }
    var name = nameParts.join(" ");
    if (!name && concatName !== null) name = String(concatName).trim();
    if (!name) {
      name = "未設定 (ID:" + id + ")";
      warnings.push({
        row: excelRow,
        code: "MISSING_NAME",
        message: excelRow + "行目の氏名が空です",
      });
    }

    var birthStr = meta[COLUMN_MAP.birthYear] !== null ? String(meta[COLUMN_MAP.birthYear]) : "";
    if (name.indexOf("XXX") !== -1 || birthStr.indexOf("XXX") !== -1) {
      warnings.push({
        row: excelRow,
        code: "PLACEHOLDER_VALUE",
        message: excelRow + "行目（" + name + "）に未確定プレースホルダー値（XXX/XXXX）が含まれています",
      });
    }

    var effectiveDepth = levels ? getEffectiveDepth_(levels) : 0;
    var parsedGen = parseGenerationNumber_(meta[COLUMN_MAP.generation]);
    var generation =
      parsedGen !== null
        ? parsedGen
        : effectiveDepth > 0
          ? effectiveDepth
          : meta[COLUMN_MAP.generation] || undefined;

    if (parsedGen !== null && effectiveDepth > 0 && parsedGen !== effectiveDepth) {
      warnings.push({
        row: excelRow,
        code: "GENERATION_MISMATCH",
        message:
          excelRow +
          "行目（" +
          name +
          "）の世代(" +
          parsedGen +
          ")とグループ階層(" +
          effectiveDepth +
          ")が一致しません",
      });
    }

    var groupKey = levels ? levels.join("-") : rawGroupCode;
    var parentLevels = levels ? getParentLevels_(levels) : null;
    var parentGroupKey = parentLevels ? parentLevels.join("-") : null;

    if (!levels && !rawGroupCode) {
      warnings.push({
        row: excelRow,
        code: "MISSING_GROUP_CODE",
        message: excelRow + "行目（" + name + "）のグループコードが未設定のため孤立ノードとして扱います",
      });
    }

    meta._row = excelRow;

    parsedRows.push({
      member: {
        id: id,
        name: name,
        generation: generation,
        parentIds: [],
        spouseIds: [],
        branch: undefined,
        meta: meta,
      },
      excelRow: excelRow,
      levels: levels,
      groupKey: groupKey,
      parentGroupKey: parentGroupKey,
      effectiveDepth: effectiveDepth,
    });
  }

  // Group by canonical groupKey
  var membersByGroup = {};
  for (var i = 0; i < parsedRows.length; i++) {
    var pr = parsedRows[i];
    if (!pr.groupKey) continue;
    if (!membersByGroup[pr.groupKey]) membersByGroup[pr.groupKey] = [];
    membersByGroup[pr.groupKey].push(pr);
  }

  // Derive readable branch labels from Gen 2 representatives
  var gen2Groups = {};
  for (var j = 0; j < parsedRows.length; j++) {
    var row2 = parsedRows[j];
    if (row2.levels && row2.effectiveDepth === 2) {
      var bNum = row2.levels[1];
      if (!gen2Groups[bNum]) gen2Groups[bNum] = [];
      gen2Groups[bNum].push(row2);
    }
  }

  var surnameCounts = {};
  var gen2Keys = Object.keys(gen2Groups);
  for (var k = 0; k < gen2Keys.length; k++) {
    var repSurname = String(gen2Groups[gen2Keys[k]][0].member.meta[COLUMN_MAP.lastName] || "").trim();
    if (repSurname) surnameCounts[repSurname] = (surnameCounts[repSurname] || 0) + 1;
  }

  var branchLabels = { "0": "本家 (ルート)" };
  for (var k2 = 0; k2 < gen2Keys.length; k2++) {
    var keyStr = gen2Keys[k2];
    var rep = gen2Groups[keyStr][0].member;
    var sName = String(rep.meta[COLUMN_MAP.lastName] || "").trim();
    var fName = String(rep.meta[COLUMN_MAP.firstName] || "").trim();
    if (sName && surnameCounts[sName] > 1 && fName) {
      branchLabels[keyStr] = keyStr + "系統 (" + sName + " " + fName + ")";
    } else if (sName) {
      branchLabels[keyStr] = keyStr + "系統 (" + sName + ")";
    } else {
      branchLabels[keyStr] = keyStr + "系統";
    }
  }

  // Populate spouses
  var groupKeys = Object.keys(membersByGroup);
  for (var gIdx = 0; gIdx < groupKeys.length; gIdx++) {
    var gk = groupKeys[gIdx];
    var gRows = membersByGroup[gk];
    if (gRows.length > 2) {
      warnings.push({
        row: gRows[0].excelRow,
        code: "LARGE_SPOUSE_GROUP",
        message: "グループ「" + gk + "」に " + gRows.length + " 名が所属しています",
      });
    }
    if (gRows.length > 1) {
      for (var a = 0; a < gRows.length; a++) {
        var sp = [];
        for (var b = 0; b < gRows.length; b++) {
          if (a !== b) sp.push(gRows[b].member.id);
        }
        gRows[a].member.spouseIds = sp;
      }
    }
  }

  // Populate branch & parents
  var members = [];
  for (var pIdx = 0; pIdx < parsedRows.length; pIdx++) {
    var item = parsedRows[pIdx];
    if (item.levels) {
      var bn = String(item.levels[1] || 0);
      item.member.branch = branchLabels[bn] || bn + "系統";
    } else {
      item.member.branch = "未分類";
    }

    if (item.parentGroupKey) {
      var pRows = membersByGroup[item.parentGroupKey];
      if (pRows && pRows.length > 0) {
        item.member.parentIds = pRows.map(function (x) {
          return x.member.id;
        });
      } else {
        warnings.push({
          row: item.excelRow,
          code: "MISSING_PARENT_GROUP",
          message:
            item.excelRow +
            "行目（" +
            item.member.name +
            "）の親グループ「" +
            item.parentGroupKey +
            "」が見つかりません",
        });
      }
    }
    members.push(item.member);
  }

  // Build edges & cycle detection
  var edges = [];
  var seenEdge = {};
  var childrenMap = {};

  for (var mIdx = 0; mIdx < members.length; mIdx++) {
    var m = members[mIdx];
    for (var pi = 0; pi < m.parentIds.length; pi++) {
      var pid = m.parentIds[pi];
      var pcId = "pc:" + pid + "->" + m.id;
      if (!seenEdge[pcId]) {
        seenEdge[pcId] = true;
        edges.push({ id: pcId, source: pid, target: m.id, type: "parent-child" });
        if (!childrenMap[pid]) childrenMap[pid] = [];
        childrenMap[pid].push(m.id);
      }
    }
    for (var si = 0; si < m.spouseIds.length; si++) {
      var sid = m.spouseIds[si];
      var pair = [m.id, sid].sort();
      var spId = "spouse:" + pair[0] + "-" + pair[1];
      if (!seenEdge[spId]) {
        seenEdge[spId] = true;
        edges.push({ id: spId, source: pair[0], target: pair[1], type: "spouse" });
      }
    }
  }

  var visitState = {};
  function dfsCycle(nodeId, path) {
    visitState[nodeId] = 1;
    var ch = childrenMap[nodeId] || [];
    for (var ci = 0; ci < ch.length; ci++) {
      var nxt = ch[ci];
      if (visitState[nxt] === 1) {
        warnings.push({
          row: rowById[nxt] || 0,
          code: "CYCLE_DETECTED",
          message: "親子関係に循環参照が検出されました: " + path.concat([nxt]).join(" -> "),
        });
      } else if (!visitState[nxt]) {
        dfsCycle(nxt, path.concat([nxt]));
      }
    }
    visitState[nodeId] = 2;
  }
  for (var cIdx = 0; cIdx < members.length; cIdx++) {
    if (!visitState[members[cIdx].id]) {
      dfsCycle(members[cIdx].id, [members[cIdx].id]);
    }
  }

  return {
    headers: headers,
    members: members,
    edges: edges,
    warnings: warnings,
    lastSyncedAt: new Date().toISOString(),
    canEdit: hasEditTokenConfigured_(),
  };
}

/**
 * Backup `一覧` sheet to a hidden snapshot sheet before any write-back (keeps latest 5 backups).
 */
function createBackupSheet_(ss, sourceSheet) {
  var stamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyyMMdd_HHmmss");
  var backupName = "_backup_" + stamp;
  var copied = sourceSheet.copyTo(ss).setName(backupName);
  copied.hideSheet();

  // Prune old backups beyond latest 5
  var allSheets = ss.getSheets();
  var backupSheets = [];
  for (var i = 0; i < allSheets.length; i++) {
    if (allSheets[i].getName().indexOf("_backup_") === 0) {
      backupSheets.push(allSheets[i]);
    }
  }
  backupSheets.sort(function (a, b) {
    return a.getName().localeCompare(b.getName());
  });
  while (backupSheets.length > 5) {
    var oldest = backupSheets.shift();
    ss.deleteSheet(oldest);
  }
  return backupName;
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || "members";
    var ss = getTargetSpreadsheet_();

    if (action === "health") {
      var payload = buildMembersPayload_();
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        sheetName: COLUMN_MAP.sheetName,
        lastSyncedAt: payload.lastSyncedAt,
        memberCount: payload.members.length,
        canEdit: payload.canEdit,
      });
    }

    if (action === "schema") {
      var p = buildMembersPayload_();
      return jsonResponse_({
        ok: true,
        columnMap: COLUMN_MAP,
        headers: p.headers,
      });
    }

    return jsonResponse_(buildMembersPayload_());
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err.message || String(err),
    });
  }
}

/**
 * Safe write-back API (Phase 3).
 * Accepts `Content-Type: text/plain;charset=utf-8` JSON string to avoid CORS preflight.
 * Requires `EDIT_TOKEN` configured in Script Properties.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var bodyText = (e && e.postData && e.postData.contents) || "{}";
    var req = JSON.parse(bodyText);
    var action = req.action || "";

    var expectedToken = PropertiesService.getScriptProperties().getProperty("EDIT_TOKEN");
    if (!expectedToken || String(expectedToken).trim() === "") {
      return jsonResponse_({
        ok: false,
        code: "READ_ONLY_MODE",
        error: "現在このスプレッドシート API は閲覧専用モードです（EDIT_TOKEN 未設定）。",
      });
    }
    if (req.token !== expectedToken) {
      return jsonResponse_({
        ok: false,
        code: "UNAUTHORIZED",
        error: "編集パスコードが正しくありません。",
      });
    }

    if (action === "verifyToken") {
      return jsonResponse_({ ok: true, verified: true });
    }

    lock.waitLock(15000);

    var ss = getTargetSpreadsheet_();
    var sheet = ss.getSheetByName(COLUMN_MAP.sheetName);
    if (!sheet) {
      throw new Error("シート「" + COLUMN_MAP.sheetName + "」が見つかりません。");
    }

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headerRowIdx = detectHeaderRowIndex_(values).index;
    var headerColMap = {};
    for (var c = 0; c < values[headerRowIdx].length; c++) {
      var h = normalizeCellValue_(values[headerRowIdx][c]);
      if (h !== null) headerColMap[String(h).trim()] = c + 1; // 1-indexed col
    }

    var backupName = createBackupSheet_(ss, sheet);

    if (action === "updateMember") {
      var targetRow = Number(req.row);
      var metaUpdates = req.meta || {};
      if (!targetRow || targetRow <= headerRowIdx + 1) {
        throw new Error("更新対象の行番号が不正です: " + targetRow);
      }

      var keys = Object.keys(metaUpdates);
      for (var i = 0; i < keys.length; i++) {
        var colName = keys[i];
        if (FORMULA_COLUMNS[colName] || colName.indexOf("_") === 0) continue;
        var colIndex = headerColMap[colName];
        if (!colIndex) continue;
        var val = metaUpdates[colName];
        sheet.getRange(targetRow, colIndex).setValue(val === null || val === undefined ? "" : val);
      }

      SpreadsheetApp.flush();
      return jsonResponse_({
        ok: true,
        backupSheet: backupName,
        payload: buildMembersPayload_(),
      });
    }

    if (action === "addMember") {
      var newMeta = req.meta || {};
      // Find first blank template row (where 氏 and 名 are both empty) or append after last data row
      var insertRow = lastRow + 1;
      var lastNameCol = headerColMap[COLUMN_MAP.lastName];
      var firstNameCol = headerColMap[COLUMN_MAP.firstName];
      for (var r = headerRowIdx + 1; r < values.length; r++) {
        var ln = lastNameCol ? normalizeCellValue_(values[r][lastNameCol - 1]) : null;
        var fn = firstNameCol ? normalizeCellValue_(values[r][firstNameCol - 1]) : null;
        if (ln === null && fn === null) {
          insertRow = r + 1;
          break;
        }
      }

      // Ensure formula columns (`＃`, `グループ`, `年齢`, `Concatinate`) are populated from previous data row
      // (Covers both blank template rows like 67-70 that lack `グループ` formula and newly appended rows 71+)
      if (insertRow > headerRowIdx + 1) {
        var sourceFormulaRow = insertRow - 1;
        var fKeys = Object.keys(FORMULA_COLUMNS);
        for (var fi = 0; fi < fKeys.length; fi++) {
          var fCol = headerColMap[fKeys[fi]];
          if (!fCol) continue;
          var targetCell = sheet.getRange(insertRow, fCol);
          if (!targetCell.getFormula()) {
            sheet
              .getRange(sourceFormulaRow, fCol)
              .copyTo(targetCell, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
          }
        }
      }

      var newKeys = Object.keys(newMeta);
      for (var j = 0; j < newKeys.length; j++) {
        var kName = newKeys[j];
        if (FORMULA_COLUMNS[kName] || kName.indexOf("_") === 0) continue;
        var cIdx = headerColMap[kName];
        if (!cIdx) continue;
        var v = newMeta[kName];
        sheet.getRange(insertRow, cIdx).setValue(v === null || v === undefined ? "" : v);
      }

      SpreadsheetApp.flush();
      return jsonResponse_({
        ok: true,
        insertedRow: insertRow,
        backupSheet: backupName,
        payload: buildMembersPayload_(),
      });
    }

    if (action === "deleteMember") {
      var delRow = Number(req.row);
      var expectedName = String(req.expectedName || "").trim();
      if (!delRow || delRow <= headerRowIdx + 1 || delRow > lastRow) {
        throw new Error("削除対象の行番号が不正です: " + delRow);
      }

      // Row-shift protection: confirm the target row's name matches before deleting
      var lnCol = headerColMap[COLUMN_MAP.lastName];
      var fnCol = headerColMap[COLUMN_MAP.firstName];
      var rowLn = lnCol ? normalizeCellValue_(values[delRow - 1][lnCol - 1]) : null;
      var rowFn = fnCol ? normalizeCellValue_(values[delRow - 1][fnCol - 1]) : null;
      var actualName = [rowLn, rowFn]
        .filter(function (v) {
          return v !== null && v !== undefined && String(v).trim() !== "";
        })
        .join(" ");

      if (expectedName && actualName && actualName !== expectedName) {
        throw new Error(
          "安全のため削除を中止しました。指定行(Row " +
            delRow +
            ")の氏名が「" +
            actualName +
            "」になっており、画面上の「" +
            expectedName +
            "」と一致しません。画面を更新してから再度お試しください。"
        );
      }

      sheet.deleteRow(delRow);
      SpreadsheetApp.flush();
      return jsonResponse_({
        ok: true,
        deletedRow: delRow,
        deletedName: actualName || expectedName,
        backupSheet: backupName,
        payload: buildMembersPayload_(),
      });
    }

    return jsonResponse_({
      ok: false,
      error: "不明な action です: " + action,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err.message || String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (e2) {
      // Ignore if lock was not acquired
    }
  }
}
