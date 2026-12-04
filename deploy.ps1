git add .
git commit -m "Auto-deploy update"
git push origin main
npm run build
npx gh-pages -d dist
