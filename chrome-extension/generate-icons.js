// Render the toolbar and extension management icons from the popup's stamp.
const fs = require("node:fs");
const path = require("node:path");
const { Resvg } = require("@resvg/resvg-js");

const icons = path.join(__dirname, "icons");
const source = fs.readFileSync(path.join(icons, "icon.svg"));
for (const width of [16, 32, 48, 128]) {
  const renderer = new Resvg(source, { fitTo: { mode: "width", value: width } });
  fs.writeFileSync(path.join(icons, `icon${width}.png`), renderer.render().asPng());
}
