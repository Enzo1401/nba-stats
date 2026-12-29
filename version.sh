#!/usr/bin/env bash
# Ajoute « ?v=empreinte » aux fichiers du site, juste avant sa mise en ligne. Ne jamais enregistrer le résultat dans le dépôt.
set -euo pipefail
cd "$1"
v=$(cat index.html ./*.css ./*.js | sha1sum | cut -c1-8)
sed -i -E "s#from '\./([a-z]+)\.js'#from './\1.js?v=$v'#" ./*.js
sed -i -E "s#(href=\"style\.css|src=\"app\.js)\"#\1?v=$v\"#" index.html
grep -q "app.js?v=$v" index.html && grep -q "live.js?v=$v" app.js
echo "Version $v"
