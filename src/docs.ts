import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { PDFParse } from 'pdf-parse'
import mammoth from 'mammoth'
export async function extract(data: Buffer, file: string) {
  if (/\.docx$/i.test(file)) return (await mammoth.extractRawText({ buffer: data })).value
  if (/\.pdf$/i.test(file)) {
    const reader = new PDFParse({ data: new Uint8Array(data) })
    try {
      return (await reader.getText({ first: 15 })).text
    } finally {
      await reader.destroy()
    }
  }
  return data.toString('utf8')
}
export async function renderPDF(text: string) {
  const pdf = await PDFDocument.create(),
    normal = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const allowed = new Set(normal.getCharacterSet())
  let page = pdf.addPage([595, 842]),
    y = 779
  for (const [i, line] of text.split('\n').entries()) {
    const font = i === 0 ? bold : normal,
      size = i === 0 ? 19 : 11
    let row = ''
    function draw() {
      if (y < 55) {
        page = pdf.addPage([595, 842])
        y = 780
      }
      page.drawText(row, {
        x: 50,
        y,
        size,
        font,
        color: i === 0 ? rgb(0.02, 0.3, 0.31) : rgb(0.1, 0.17, 0.25),
      })
      y -= i === 0 ? 31 : 16
      row = ''
    }
    for (const word of line.normalize().split(/\s+/)) {
      if (
        row &&
        font.widthOfTextAtSize(
          row +
            ' ' +
            Array.from(word)
              .filter((c) => allowed.has(c.codePointAt(0)!))
              .join(''),
          size,
        ) > 492
      )
        draw()
      if (row) row += ' '
      for (const char of word) {
        const s = allowed.has(char.codePointAt(0)!) ? char : '?'
        if (font.widthOfTextAtSize(row + s, size) > 492) draw()
        row += s
      }
    }
    draw()
  }
  return Buffer.from(await pdf.save())
}
