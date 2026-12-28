import fs from "node:fs";import path from "node:path";
const dir="wallet-preview-build";const assets=fs.readdirSync(path.join(dir,"assets"));const js=assets.filter(x=>x.endsWith(".js"));const css=assets.filter(x=>x.endsWith(".css"));if(js.length!==1||css.length!==1)throw Error("Expected standalone JS and CSS");
const script=fs.readFileSync(path.join(dir,"assets",js[0]),"utf8").replace(/<\/script/gi,"<\\/script");
const style=fs.readFileSync(path.join(dir,"assets",css[0]),"utf8").replace(/<\/style/gi,"<\\/style");
if(/import\s*\(/.test(script))throw Error("Unexpected lazy imports");
fs.mkdirSync("wallet-preview-artifact",{recursive:true});fs.writeFileSync("wallet-preview-artifact/index.html",'<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Wallet · Studio Preview</title><style>'+style+'</style></head><body><div id="root"></div><script type="module">'+script+'</script></body></html>');