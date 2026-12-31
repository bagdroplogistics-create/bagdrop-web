/**
 * Bagdrop x MGAS sheet filler (Google Apps Script).
 *
 * Paste into the Google Sheet: Extensions > Apps Script. Deploy as a Web app
 * (Execute as: Me, Who has access: Anyone). Set the Script property MGAS_SECRET
 * (Project Settings > Script properties) to the same long password you put in
 * Vercel as MGAS_SHEET_SECRET.
 *
 * What it does (and nothing else):
 *   action "assign": fills the row whose MGAS Code matches, ONLY if that row is
 *                    still "Available" (or already holds the same booking = safe repeat).
 *   action "cancel": sets Status = Cancelled on every row of a booking. Codes are never reused.
 * It never touches the columns MGAS fills in (Handed to MGAS, Remarks).
 * It never writes rates, amounts or payment details.
 */
var SHEET_NAME = 'MGAS Code Register';
var HEADER_ROWS = 4;

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('MGAS_SECRET');
    var body = JSON.parse(e.postData.contents);
    if (!secret || secret.length < 24 || body.secret !== secret) return out({ ok: false, error: 'unauthorized' });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
      if (!sh) return out({ ok: false, error: 'sheet not found' });
      var last = sh.getLastRow();
      var data = sh.getRange(HEADER_ROWS + 1, 1, Math.max(last - HEADER_ROWS, 1), 15).getValues();

      if (body.action === 'assign') {
        var results = [];
        (body.rows || []).forEach(function (r) {
          var idx = -1;
          for (var i = 0; i < data.length; i++) if (String(data[i][0]).trim() === r.code) { idx = i; break; }
          if (idx < 0) { results.push({ code: r.code, result: 'code_not_in_sheet' }); return; }
          var status = String(data[idx][1]).trim();
          var booking = String(data[idx][5]).trim();
          if (status === 'Assigned' && booking === r.bookingId) { results.push({ code: r.code, result: 'already_done' }); return; }
          if (status !== 'Available') { results.push({ code: r.code, result: 'not_available_' + status }); return; }
          var row = HEADER_ROWS + 1 + idx;
          sh.getRange(row, 2, 1, 11).setValues([[
            'Assigned', r.dateAssigned, r.customerName, r.mobile, r.bookingId, r.bookingId,
            r.bagNo, r.totalBags || '', r.flight, r.arrivalDate, r.arrivalTime
          ]]);
          sh.getRange(row, 14).setValue(r.destination || '');
          results.push({ code: r.code, result: 'filled' });
        });
        return out({ ok: true, results: results });
      }

      if (body.action === 'list') {
        // Read-only: which booking IDs already hold codes in the sheet (no customer phone numbers returned).
        var items = [];
        for (var k = 0; k < data.length; k++) {
          var bid = String(data[k][5]).trim();
          if (bid && String(data[k][1]).trim() === 'Assigned') items.push({ code: String(data[k][0]).trim(), bookingId: bid });
        }
        return out({ ok: true, items: items });
      }

      if (body.action === 'cancel') {
        var n = 0;
        for (var j = 0; j < data.length; j++) {
          if (String(data[j][5]).trim() === body.bookingId && String(data[j][1]).trim() === 'Assigned') {
            sh.getRange(HEADER_ROWS + 1 + j, 2).setValue('Cancelled'); n++;
          }
        }
        return out({ ok: true, cancelled: n });
      }
      return out({ ok: false, error: 'unknown action' });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
