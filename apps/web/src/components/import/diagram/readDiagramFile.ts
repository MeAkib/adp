import { ImportError, parseDrawio, parseVsdx, type ImportedDiagram } from '@adp/diagram-import';

/** Parse an uploaded diagrams.net or Visio file. Throws ImportError with a user message. */
export async function readDiagramFile(file: File): Promise<ImportedDiagram> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.vsd'))
    throw new ImportError('Old Visio .vsd files are not supported. Open the file in Visio and save it as .vsdx.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith('.vsdx')) return parseVsdx(bytes);
  if (name.endsWith('.drawio') || name.endsWith('.xml') || name.endsWith('.dio'))
    return parseDrawio(new TextDecoder().decode(bytes));
  throw new ImportError('Choose a .drawio, .xml or .vsdx file.');
}
