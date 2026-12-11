export interface SheetData {
  name: string;
  rows: (string | number | boolean | null | undefined)[][];
}
const encoder = new TextEncoder();
function escapeXml(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
function columnName(num: number): string {
  let s = '';
  for (num++;num > 0;num = Math.floor((num - 1) / 26))
    s = String.fromCharCode(65 + (num - 1) % 26) + s;
  return s;
}
const styles = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
${['FF174159','FFEAF5F4','FFFFEBC5'].map(color=>`<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">${[0,2,3,4].map(fill=>`<xf numFmtId="0" fontId="${fill===2?1:0}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function sheetXml(rows: SheetData['rows']): string {
  const widths = (rows[0] || []).map(v=>String(v).length + 6);
  const body = rows.map((row,r)=>`<row r="${r+1}" ht="${r?21:29}" customHeight="1">${row.map((value,c)=>{
    widths[c]=Math.max(widths[c] || 0,String(value ?? '').length+3);
    const style=!r?1:c===0 && value==='Sin asignar'?3:r%2===0?2:0;
    if(typeof value === "number" && Number.isFinite(value)) return `<c r="${columnName(c)}${r+1}" s="${style}"><v>${value}</v></c>`;
    return `<c r="${columnName(c)}${r+1}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const cols=widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${Math.max(14,Math.min(52,width))}" customWidth="1"/>`).join('');
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <sheetViews><sheetView workbookViewId="0"><pane ${widths.length>2?'xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight"':'ySplit="1" topLeftCell="A2" activePane="bottomLeft"'} state="frozen"/></sheetView></sheetViews>
    ${cols?'<cols>'+cols+'</cols>':''}<sheetData>${body}</sheetData>
    ${cols?`<autoFilter ref="A1:${columnName(widths.length-1)}${rows.length}"/>`:''}</worksheet>`;
}
function u16(n: number): number[] {
  return [n & 255, (n >>> 8) & 255];
}
function u32(n: number): number[] {
  return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
}
const crcTable = Array.from({
  length: 256
}, (_, i) => {
  let c = i;
  for (let j = 0;j < 8;j++)
    c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes)
    crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function packZip(files: {
  path: string;
  text: string;
}[]): Blob {
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path), data = encoder.encode(file.text), crc = crc32(data);
    const local = new Uint8Array([
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(name.length),
      ...u16(0),
      ...name
    ]);
    locals.push(local, data);
    const central = new Uint8Array([
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(name.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset),
      ...name
    ]);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((n, part) => n + part.length, 0);
  const final = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(files.length),
    ...u16(files.length),
    ...u32(centralSize),
    ...u32(offset),
    ...u16(0)
  ]);
  return new Blob([...locals, ...centrals, final].map(b => new Uint8Array(b).buffer as ArrayBuffer), {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}
export function createXlsx(sheets: SheetData[]): Blob {
  const used = new Set<string>();
  const normalized = sheets.map((sheet, i) => {
    let name = (sheet.name.replace(/[\\/?*\[\]:]/g, '_').slice(0, 31).trim() || `Hoja ${i + 1}`);
    const original = name;
    for (let suffix = 2;used.has(name.toLowerCase());suffix++)
      name = `${original.slice(0, 27)}_${suffix}`;
    used.add(name.toLowerCase());
    return {
      ...sheet,
      name
    };
  });
  const types = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${normalized.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${normalized.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const sheetRels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${normalized.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`;
  return packZip([
    { path: 'xl/styles.xml', text: styles },
    {
      path: '[Content_Types].xml',
      text: types
    },
    {
      path: '_rels/.rels',
      text: rels
    },
    {
      path: 'xl/workbook.xml',
      text: workbook
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      text: sheetRels
    },
    ...normalized.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      text: sheetXml(s.rows)
    }))
  ]);
}
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

