// T393: minimal SpreadsheetML workbook in a STORE ZIP, without external dependencies.
(function () {
  'use strict';
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, function (_, n) {
    for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    bytes.forEach(function (byte) { crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8); });
    return (crc ^ 0xffffffff) >>> 0;
  }
  function xml(value) {
    return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function zip(files) {
    const parts = [], directory = [];
    let offset = 0, directorySize = 0;
    Object.keys(files).forEach(function (path) {
      const name = encoder.encode(path), data = encoder.encode(files[path]), crc = crc32(data);
      const header = new Uint8Array(30 + name.length), local = new DataView(header.buffer);
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
      local.setUint16(12, 33, true); // DOS date: January 1, 1980.
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true); header.set(name, 30);
      const central = new Uint8Array(46 + name.length), view = new DataView(central.buffer);
      view.setUint32(0, 0x02014b50, true); view.setUint16(4, 20, true); view.setUint16(6, 20, true);
      view.setUint16(14, 33, true); view.setUint32(16, crc, true);
      view.setUint32(20, data.length, true); view.setUint32(24, data.length, true);
      view.setUint16(28, name.length, true); view.setUint32(42, offset, true); central.set(name, 46);
      parts.push(header, data); directory.push(central);
      offset += header.length + data.length; directorySize += central.length;
    });
    const end = new Uint8Array(22), view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true); view.setUint16(8, directory.length, true); view.setUint16(10, directory.length, true);
    view.setUint32(12, directorySize, true); view.setUint32(16, offset, true);
    return new Blob(parts.concat(directory, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  window.doorWorkbook = function (rows) {
    const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const preamble = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const widths = [18, 10, 20, 8, 22, 34, 20, 28, 20, 10, 22, 9, 24, 14, 14, 24];
    const columns = widths.map(function (width, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>'; }).join('');
    const cells = rows.map(function (row, index) {
      return '<row r="' + (index + 1) + '">' + row.map(function (value, col) {
        const ref = String.fromCharCode(65 + col) + (index + 1);
        return typeof value === 'number' ? '<c r="' + ref + '" t="n"><v>' + value + '</v></c>' :
          '<c r="' + ref + '" t="inlineStr"' + (index === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    return zip({
      '[Content_Types].xml': preamble + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels': preamble + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': preamble + '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets><sheet name="Guests" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': preamble + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': preamble + '<styleSheet xmlns="' + ns + '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      'xl/worksheets/sheet1.xml': preamble + '<worksheet xmlns="' + ns + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + columns + '</cols><sheetData>' + cells + '</sheetData></worksheet>'
    });
  };
}());
