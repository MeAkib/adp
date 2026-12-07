import { ImportError, readCsv, readXlsx, type Sheet } from '@adp/diagram-import';

/** Read an uploaded .xlsx or .csv into sheets (rows of strings). Throws ImportError with a user message. */
export async function readSheetFile(file: File): Promise<Sheet[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls')) throw new ImportError('Old .xls files are not supported. Save the file as .xlsx or .csv.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith('.xlsx')) return readXlsx(bytes);
  if (name.endsWith('.csv') || name.endsWith('.txt')) return readCsv(new TextDecoder().decode(bytes));
  throw new ImportError('Choose an .xlsx or .csv file.');
}
