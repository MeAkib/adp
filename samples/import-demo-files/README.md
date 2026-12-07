# Import demo files

Files to test the import screens. Click **Diagrams → Import** for diagram files and **Inventory → Import from Excel**
for asset files. To start from clean demo data: **Diagrams → Reset demo data**.

## Diagram files (Diagrams → Import)

| File | What it tests | What you should see |
|---|---|---|
| `network-apac.drawio` | Basic draw.io: Cisco stencils, a host group with VMs inside, edge labels, a text block, a line with a loose end | 13 shapes, 10 mapped automatically, 3 to review (App VM 3, NAS box, legend text). Warning: 1 line with a loose end. 8 shapes linked to assets |
| `hybrid-cloud-2-pages.drawio` | **2 pages.** Page 1 is **compressed** (old draw.io format) and uses AWS icons (EC2, RDS, S3, Lambda, ALB) and AWS group boxes drawn *around* shapes. Page 2 is plain: nested containers (site › host › VMs) | Use the **Page** picker. AWS page: zones nest *AWS Cloud › VPC › subnet*, every icon gets the right type, `CRM API` links to APP-CRM (from shape data). DR page: 7 shapes, only 1 linked — see the trap below |
| `datacenter-sydney.vsdx` | **Visio, 3 pages**, built from a real Visio file: Router/Switch masters, a group (→ zone), shape data with an Asset ID, dashed connectors, one connector glued at one end only, a text box | Page "Sydney network": 10 shapes; links by shape data (CRM), ID in label (LB-SYD-01) and name (File server, HR DB); 1 connector warning. Page "Backup": dashed lines. Page "Notes": text only |
| `broken-not-a-diagram.drawio` | A web page with the wrong extension | Clear error: not a diagrams.net file |
| `old-format.vsd` | Old binary Visio format | Clear error: save as .vsdx in Visio |

### Trap on purpose

In `hybrid-cloud-2-pages.drawio` (page "Melbourne DR"), the shape **"HR DB (replica of DB-HR-01)"** links to the real
`DB-HR-01` because the ID is in its label. The review list says *"Matched by ID in label"* — the right action is to set
the asset to **Not linked**. This is why matches are shown, not applied silently.

## Asset files (Inventory → Import from Excel)

| File | What it tests | What you should see |
|---|---|---|
| `assets-apac.xlsx` | Normal Excel export with different column names (Category, Site, Sensitivity, Make, Rack) | Mapping: 7 matched, 2 "suggested · check", Rack not imported. Check: 4 new, 2 updates, 2 no change, 2 errors (missing ID, unknown type "Firewal"), 2 warnings |
| `assets-melbourne.csv` | **CSV with `;` separator**, a BOM, quoted values with commas (`"Personal, Health"`, `"NetApp, Inc."`) | All columns matched. 5 new (warning: new location Melbourne DC), 1 update (DB-HR-01 owner) |
| `assets-bad-columns.xlsx` | Unusual headers and **2 sheets** (data + notes) | "Map a column to: Location" — map **Building → Location** yourself. Then: 3 errors (unknown type "Toaster", duplicate ID, missing ID), warnings for new location and unknown data class |

## Try this order (cross-file test)

1. Import `assets-melbourne.csv` (adds SRV-MEL-01, VM-DR-01/02, ST-MEL-01, FW-MEL-01).
2. Import `hybrid-cloud-2-pages.drawio`, page **Melbourne DR**: now **6 of 7** shapes link to assets automatically (before: 1).

## Notes

- Visio connectors look rough in LibreOffice (it does not re-route them); Visio redraws glued connectors when it opens the file.
- `network-apac.drawio` and `assets-apac.xlsx` are also served by the app (`/samples/...`) for the "Try the sample" links.
