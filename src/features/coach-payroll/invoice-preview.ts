export async function showSpreadsheetInvoice(blob: Blob, tab: Window, fileName: string) {
  const module = await import('exceljs')
  const ExcelJS = module.default ?? module
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(new Uint8Array(await blob.arrayBuffer()) as never)

  const doc = tab.document
  doc.open()
  doc.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Invoice preview</title><style>body{font:14px system-ui,sans-serif;margin:0;background:#f8f6f3;color:#271d18}main{max-width:1200px;margin:auto;padding:24px}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 10px}p{color:#71665f;margin:0 0 18px}.sheet{overflow:auto;background:white;border:1px solid #ddd3ca;border-radius:12px}table{border-collapse:collapse;min-width:100%;white-space:pre-wrap}td{min-width:75px;padding:8px 12px;border:1px solid #eee8e2;vertical-align:top}tr:nth-child(even){background:#fcfaf8}@media print{body{background:white}main{padding:0}.sheet{border:0;overflow:visible}}</style></head><body><main></main></body></html>')
  doc.close()
  const main = doc.querySelector('main')!
  const title = doc.createElement('h1')
  title.textContent = 'Invoice preview'
  main.append(title)
  const name = doc.createElement('p')
  name.textContent = fileName
  main.append(name)
  for (const worksheet of workbook.worksheets) {
    const heading = doc.createElement('h2')
    heading.textContent = worksheet.name
    main.append(heading)
    const sheet = doc.createElement('div')
    sheet.className = 'sheet'
    const table = doc.createElement('table')
    for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber)
      const tr = doc.createElement('tr')
      for (let column = 1; column <= worksheet.columnCount; column += 1) {
        const td = doc.createElement('td')
        td.textContent = row.getCell(column).text || ''
        tr.append(td)
      }
      table.append(tr)
    }
    sheet.append(table)
    main.append(sheet)
  }
}
