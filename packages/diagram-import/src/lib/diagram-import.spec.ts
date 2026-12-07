import { readFileSync } from 'fs';
import { join } from 'path';
import { deflateSync, strToU8, zipSync } from 'fflate';
import { SAMPLE_ASSETS, validateDoc } from '@adp/diagram-model';
import {
  ImportError,
  buildDoc,
  defaultDecisions,
  matchAssets,
  needsReview,
  parseDrawio,
  parseVsdx,
  detectType,
} from '../index';

const fixture = (name: string) => readFileSync(join(__dirname, '../fixtures', name));

const drawio = (cells: string) => `<mxfile><diagram name="Net"><mxGraphModel><root>
  <mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;

describe('detectType', () => {
  it('trusts the stencil and reads its last part first', () => {
    expect(detectType('mxgraph.cisco.routers.router', '')).toEqual({ type: 'router', source: 'stencil' });
    expect(detectType('mxgraph.cisco.storage.cloud', '')).toEqual({ type: 'cloud', source: 'stencil' });
    expect(detectType('mxgraph.veeam.vmware_host', '')).toEqual({ type: 'server', source: 'stencil' });
    expect(detectType('mxgraph.aws4.resourceIcon mxgraph.aws4.elastic_load_balancing', '').type).toBe('loadbalancer');
    expect(detectType('mxgraph.aws4.resourceIcon mxgraph.aws4.ec2', '').type).toBe('vm');
    expect(detectType('mxgraph.aws4.resourceIcon mxgraph.aws4.rds', '').type).toBe('database');
  });

  it('falls back to the label, then to a flagged default', () => {
    expect(detectType('', 'Billing DB')).toEqual({ type: 'database', source: 'label' });
    expect(detectType('', 'SW-APAC-01')).toEqual({ type: 'switch', source: 'label' });
    expect(detectType('', 'Mystery box')).toEqual({ type: 'server', source: 'default' });
  });
});

describe('parseDrawio', () => {
  it('reads shapes, containers, relative child positions, edges and edge labels', () => {
    const d = parseDrawio(
      drawio(`
      <mxCell id="h" value="Host SRV-APAC-01" style="swimlane;container=1" vertex="1" parent="1"><mxGeometry x="100" y="100" width="400" height="200" as="geometry"/></mxCell>
      <mxCell id="a" value="&lt;b&gt;Web&lt;/b&gt;&lt;br&gt;VM-WEB-01" style="shape=mxgraph.cisco.servers.fileserver;html=1" vertex="1" parent="h"><mxGeometry x="20" y="40" width="50" height="50" as="geometry"/></mxCell>
      <UserObject label="Orders" assetId="DB-MNL-ORD" id="b"><mxCell style="shape=cylinder3" vertex="1" parent="1"><mxGeometry x="600" y="140" width="60" height="80" as="geometry"/></mxCell></UserObject>
      <mxCell id="t" value="Legend" style="text;html=1" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="20" as="geometry"/></mxCell>
      <mxCell id="e" style="dashed=1" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
      <mxCell id="el" value="SQL" style="edgeLabel" vertex="1" connectable="0" parent="e"><mxGeometry x="0" y="0" relative="1" as="geometry"/></mxCell>
      <mxCell id="loose" edge="1" parent="1" source="a"><mxGeometry relative="1" as="geometry"/></mxCell>`),
    );
    const page = d.pages[0];
    const byId = Object.fromEntries(page.shapes.map((s) => [s.sourceId, s]));
    expect(byId['h']).toMatchObject({ kind: 'container', type: 'host' });
    expect(byId['a']).toMatchObject({
      label: 'Web VM-WEB-01',
      x: 120,
      y: 140,
      parentSourceId: 'h',
      type: 'server',
      typeSource: 'stencil',
    });
    expect(byId['b']).toMatchObject({ assetHint: 'DB-MNL-ORD', type: 'database' });
    expect(byId['t'].kind).toBe('text');
    expect(page.connectors).toEqual([{ sourceId: 'e', from: 'a', to: 'b', label: 'SQL', dashed: true }]);
    expect(page.warnings[0]).toMatch(/1 line has a loose end/);
  });

  it('reads the old compressed format (real file)', () => {
    const d = parseDrawio(fixture('NetworkDiagram.xml').toString('utf8'));
    expect(d.pages[0].shapes.length).toBeGreaterThan(30);
    expect(d.pages[0].connectors.length).toBeGreaterThan(20);
  });

  it('treats AWS group boxes as containers and nests shapes by geometry (real file)', () => {
    const page = parseDrawio(fixture('aws-simple-architecture.drawio').toString('utf8')).pages[0];
    expect(page.shapes.filter((s) => s.kind === 'container').map((s) => s.label)).toEqual(
      expect.arrayContaining(['AWS Cloud', 'VPC', 'Availability Zone 1']),
    );
    const built = buildDoc(page, defaultDecisions(page, new Map(), []));
    const vpc = built.doc.shapes.find((s) => s.label === 'VPC');
    const cloud = built.doc.shapes.find((s) => s.label === 'AWS Cloud');
    expect(vpc?.parentId).toBe(cloud?.id); // zone inside zone
    expect(validateDoc(built.doc).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('explains files it cannot read', () => {
    expect(() => parseDrawio('<html></html>')).toThrow(ImportError);
    expect(() => parseDrawio('<mxfile><diagram>not-base64!!</diagram></mxfile>')).toThrow(/compressed/);
  });

  it('reads a compressed page we wrote ourselves', () => {
    const inner = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="r" value="RTR-APAC-01" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>`;
    const packed = Buffer.from(deflateSync(strToU8(encodeURIComponent(inner)))).toString('base64');
    const d = parseDrawio(`<mxfile><diagram name="Packed">${packed}</diagram></mxfile>`);
    expect(d.pages[0]).toMatchObject({ name: 'Packed', shapes: [{ label: 'RTR-APAC-01' }] });
  });
});

describe('parseVsdx (real Visio files)', () => {
  it('reads glued connectors', () => {
    const page = parseVsdx(new Uint8Array(fixture('test4_connectors.vsdx'))).pages[0];
    expect(page.shapes.map((s) => s.label)).toEqual(['Shape A', 'Shape B', 'Shape C']);
    expect(page.connectors).toHaveLength(2);
  });

  it('inherits text from the master', () => {
    const page = parseVsdx(new Uint8Array(fixture('test_master.vsdx'))).pages[0];
    expect(page.shapes.map((s) => s.label)).toContain('Master Shape A');
  });

  it('turns plain groups into containers and keeps nesting', () => {
    const page = parseVsdx(new Uint8Array(fixture('test10_nested_shapes.vsdx'))).pages[0];
    const containers = page.shapes.filter((s) => s.kind === 'container');
    expect(containers.length).toBe(3);
    const inner = page.shapes.find((s) => s.label === 'Shape 1.1.1');
    expect(inner?.parentSourceId).toBeTruthy();
  });

  it('rejects non-zip files with a clear message', () => {
    expect(() => parseVsdx(strToU8('hello'))).toThrow(/vsdx/);
  });

  it('reads shape data as an asset hint and flips Y', () => {
    const page = `<PageContents><Shapes>
      <Shape ID="1" Type="Shape" Master="2"><Cell N="PinX" V="1"/><Cell N="PinY" V="10"/><Cell N="Width" V="1"/><Cell N="Height" V="0.5"/>
        <Section N="Property"><Row N="AssetID"><Cell N="Value" V="VM-APP-01"/><Cell N="Label" V="Asset ID"/></Row></Section><Text>App</Text></Shape>
    </Shapes></PageContents>`;
    const file = zipSync({
      'visio/pages/pages.xml': strToU8(
        `<Pages><Page ID="0" NameU="P1"><PageSheet><Cell N="PageHeight" V="11"/></PageSheet><Rel r:id="rId1"/></Page></Pages>`,
      ),
      'visio/pages/_rels/pages.xml.rels': strToU8(
        `<Relationships><Relationship Id="rId1" Target="page1.xml"/></Relationships>`,
      ),
      'visio/pages/page1.xml': strToU8(page),
      'visio/masters/masters.xml': strToU8(`<Masters><Master ID="2" NameU="Virtual machine"/></Masters>`),
    });
    const s = parseVsdx(file).pages[0].shapes[0];
    expect(s).toMatchObject({ assetHint: 'VM-APP-01', type: 'vm', typeSource: 'stencil', x: 48, y: 72, w: 96, h: 48 });
  });
});

describe('matching and building', () => {
  const page = parseDrawio(
    drawio(`
    <mxCell id="1a" value="Web VM-WEB-01" vertex="1" parent="1"><mxGeometry x="0" y="0" width="50" height="50" as="geometry"/></mxCell>
    <mxCell id="2a" value="Billing DB" vertex="1" parent="1"><mxGeometry x="100" y="0" width="50" height="50" as="geometry"/></mxCell>
    <mxCell id="3a" value="Mystery" vertex="1" parent="1"><mxGeometry x="200" y="0" width="50" height="50" as="geometry"/></mxCell>
    <mxCell id="4a" value="VM-WEB-01 again" vertex="1" parent="1"><mxGeometry x="300" y="0" width="50" height="50" as="geometry"/></mxCell>
    <mxCell id="e1" edge="1" parent="1" source="1a" target="2a"><mxGeometry relative="1" as="geometry"/></mxCell>
    <mxCell id="e2" edge="1" parent="1" source="2a" target="3a"><mxGeometry relative="1" as="geometry"/></mxCell>`),
  ).pages[0];

  it('matches by id in label, then by name, and uses each asset once', () => {
    const m = matchAssets(page.shapes, SAMPLE_ASSETS);
    expect(m.get('1a')).toEqual({ assetId: 'VM-WEB-01', by: 'id-in-label' });
    expect(m.get('2a')).toEqual({ assetId: 'DB-BILLING', by: 'name' });
    expect(m.has('3a')).toBe(false);
    expect(m.has('4a')).toBe(false); // VM-WEB-01 already used
    expect(needsReview(page.shapes[2], false)).toBe(true);
  });

  it('builds a valid document: fixed cards, scaled so they do not overlap, skipped shapes drop their lines', () => {
    const m = matchAssets(page.shapes, SAMPLE_ASSETS);
    const decisions = defaultDecisions(page, m, SAMPLE_ASSETS);
    decisions['3a'].action = 'skip';
    const { doc, skippedConnectors } = buildDoc(page, decisions);
    expect(doc.shapes).toHaveLength(3);
    expect(skippedConnectors).toBe(1);
    expect(doc.shapes.every((s) => s.w === 168 && s.h === 60)).toBe(true);
    const xs = doc.shapes.map((s) => s.x).sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(168);
    expect(doc.shapes.find((s) => s.assetId === 'DB-BILLING')?.type).toBe('database');
    expect(validateDoc(doc).filter((i) => i.level === 'error')).toEqual([]);
  });
});
