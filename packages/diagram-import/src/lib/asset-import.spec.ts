import { strToU8, zipSync } from 'fflate';
import { SAMPLE_ASSETS } from '@adp/diagram-model';
import {
  applyAssetImport,
  assetTemplateCsv,
  autoMapColumns,
  checkAssetRows,
  missingFields,
  parseAssetType,
  parseDataClasses,
  readCsv,
  readXlsx,
} from '../index';

describe('readCsv', () => {
  it('handles quotes, commas in quotes, CRLF, BOM and semicolons', () => {
    expect(readCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')[0].rows).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
    expect(readCsv('a;b\n1;2')[0].rows).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('readXlsx', () => {
  it('reads shared strings, inline strings, numbers and gaps', () => {
    const file = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook><sheets><sheet name="Assets" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': strToU8(
        '<sst><si><t>Asset ID</t></si><si><r><t>Na</t></r><r><t>me</t></r></si><si><t>VM-APP-01</t></si></sst>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>42</v></c><c r="C2" t="inlineStr"><is><t>App VM</t></is></c></row>' +
          '<row r="3"></row></sheetData></worksheet>',
      ),
    });
    expect(readXlsx(file)).toEqual([
      {
        name: 'Assets',
        rows: [
          ['Asset ID', '', 'Name'],
          ['VM-APP-01', '42', 'App VM'],
        ],
      },
    ]);
  });

  it('rejects old .xls files', () => {
    expect(() => readXlsx(strToU8('not a zip'))).toThrow(/xlsx/);
  });
});

describe('column mapping', () => {
  it('maps known headers and suggests close ones', () => {
    const m = autoMapColumns(['Asset ID', 'Hostname', 'Category', 'Site', 'Sensitivity', 'OS', 'Rack']);
    expect(m.map((c) => [c.target, c.status])).toEqual([
      ['id', 'matched'],
      ['name', 'suggested'],
      ['type', 'suggested'],
      ['location', 'matched'],
      ['dataClasses', 'suggested'],
      ['attr', 'matched'],
      ['skip', 'skip'],
    ]);
    expect(m[5].attrKey).toBe('os');
    expect(missingFields(m)).toEqual([]);
    expect(missingFields(autoMapColumns(['Asset ID']))).toEqual(['name', 'type', 'location']);
  });

  it('parses types and data classes', () => {
    expect(parseAssetType('Physical server')).toBe('server');
    expect(parseAssetType('Virtual Machine')).toBe('vm');
    expect(parseAssetType('Toaster')).toBeNull();
    expect(parseDataClasses('Personal, PCI; secret / nonsense')).toEqual({
      classes: ['personal', 'financial', 'confidential'],
      unknown: ['nonsense'],
    });
  });
});

describe('checkAssetRows', () => {
  const sheet = readCsv(
    [
      'Asset ID,Name,Type,Location,Data classes,OS,Rack',
      'VM-APP-01,App VM,Virtual machine,Manila DC,Personal,RHEL 9.2,R1', // update: os
      'VM-WEB-01,Web VM,VM,Manila DC,,Ubuntu 22.04,R2', // unchanged
      'VM-NEW-01,New VM,VM,Perth DC,Personal,,R3', // new + warning (new location)
      ',No id,VM,Manila DC,,,', // error
      'VM-NEW-01,Dup,VM,Manila DC,,,', // error: duplicate
      'X-1,Thing,Toaster,Manila DC,,,', // error: type
    ].join('\n'),
  )[0];
  const mapping = autoMapColumns(sheet.rows[0], sheet.rows[1]);
  const check = checkAssetRows(sheet.rows.slice(1), mapping, SAMPLE_ASSETS);

  it('classifies rows and lists changes', () => {
    expect(check.rows.map((r) => r.status)).toEqual(['update', 'unchanged', 'new', 'error', 'error', 'error']);
    expect(check.rows[0].changes).toEqual([{ field: 'os', from: 'RHEL 8.9', to: 'RHEL 9.2' }]);
    expect(check.rows[2].warnings).toEqual(['New location "Perth DC"']);
    expect(check.rows[4].errors[0]).toMatch(/Duplicate asset ID \(also on row 4\)/);
    expect(check.counts).toEqual({ new: 1, update: 1, unchanged: 1, error: 3, warning: 1 });
    expect(check.issues[0].level).toBe('error');
  });

  it('applies only valid rows, and empty cells never blank out values', () => {
    const next = applyAssetImport(SAMPLE_ASSETS, check);
    expect(next).toHaveLength(SAMPLE_ASSETS.length + 1);
    expect(next.find((a) => a.id === 'VM-APP-01')?.attrs).toMatchObject({ os: 'RHEL 9.2', ip: '10.20.1.20' });
    expect(next.find((a) => a.id === 'X-1')).toBeUndefined();
  });

  it('ships a template that passes its own checks', () => {
    const t = readCsv(assetTemplateCsv())[0];
    const c = checkAssetRows(t.rows.slice(1), autoMapColumns(t.rows[0]), SAMPLE_ASSETS);
    expect(c.counts.error).toBe(0);
  });
});
