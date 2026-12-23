import {readFileSync} from 'node:fs';
import {compileCatalog,quote} from './src/engine.mjs';
const [catalogFile,requestFile,...extra]=process.argv.slice(2);
if(!catalogFile || !requestFile || extra.length) {
  console.error('Usage: node cli.mjs <catalog.json> <request.json>');
  process.exitCode=2;
} else {
  try {
    const read=p=>JSON.parse(readFileSync(p,'utf8'));
    const result=quote(compileCatalog(read(catalogFile)),read(requestFile));
    console.log(JSON.stringify(result,null,2));
    if(!result.ok) process.exitCode=1;
  } catch(error) {
    console.error('Catalog or input error: '+error.message);
    process.exitCode=2;
  }
}

