# START HERE: GitHub, order, errors, changes

## 1. Okasari setup (iddaru kalisi)
1. GitHub lo **Private** repo create cheyyandi. Rendo person ni collaborator ga add cheyyandi.
2. Ee `docs/` folder ni repo lo pettandi. `.gitignore`: `node_modules/ .env dist/ data/ *.geojson *.xlsx *.zip *.pdf *Map_Preview.html`
3. `client/` = System 1, `server/` = System 2. Okari folder ni inkokaru edit cheyyakudadu.
4. API_CONTRACT.md iddaru chadivi ok ante ne coding start cheyyandi.

## 2. Roju pani
```
git switch main && git pull
git switch -c fe/atlas-filters      (backend: be/atlas-api)
... pani, test ...
git add -A && git commit -m "atlas filters"
git push -u origin fe/atlas-filters
```
GitHub lo Pull Request > rendo person check > Merge. Roju raatri okasari merge chesi iddaru kalipi run chesi chudandi.

## 3. Order (guide dates)
| Date | Backend | Frontend |
|---|---|---|
| 31 Dec | B1, B2, B3 | F1, F2 |
| 1 Jan | B4 | F3 |
| 2 Jan | B5 | F4 |
| 3 Jan | real photos, review API | F5, **first real site photos** |
| 4 Jan | B6 | AI screen, **second photos** (kotta reporting week aithe) |
| 5 Jan | B7 (6 pm taruvata features vaddu) | F6 |
| 6 Jan | B8 | F7, rehearsal, submit |

## 4. Error vaste (ee prompt paste cheyyandi)
```
I got this error. Command I ran: <command>. Expected: <...>. Actual: <full error text, with secrets and real data removed>.
First explain the root cause in simple words. Then make the smallest fix, without changing docs/API_CONTRACT.md or unrelated files. Add a test for it and show me how to verify.
```
Common issues:
| Problem | Check |
|---|---|
| CORS / cookie raatledu | Vite proxy vadandi, full backend URL code lo rayakandi |
| 404 on API | contract path, `/api/v1` |
| Transaction error | MongoDB replica set ga run avutunda |
| Phone lo camera raavatledu | HTTPS kavali (deploy leda tunnel) |
| Map lo points samudram lo | [lng, lat] order |
| Merge conflict | `git pull origin main`, markers fix, test, commit |

## 5. Change cheyyali ante
```
I want this change: <change>. Do not code yet. List the files affected, whether API_CONTRACT.md or the database changes, what can break, and the tests needed. Wait for my OK.
```
Contract marithe: mundu contract PR, iddaru approve, taruvata backend, taruvata frontend. Pani chese version ki tag pettandi: `git tag v0.1 && git push --tags`. Edaina paadaithe `git revert <commit>`.

## 6. Abhishek sir ni adagalsinavi
- Ee data ni AI tools ki ivvocha? Approved data release/version edi?
- Official Handbook (naa prompts guide meeda matrame aadharapaddayi)
- Reporting week definition, AI services approval, cloud hosting approval (MongoDB Atlas / storage)
- Missing data (PROJECT_SPEC chivari section), roles confirmation

## 7. Feature work avutunda ani check
Prati step chivara AI icche "API | done | tested" table chudandi. Rendu systems merge chesaka, mock OFF chesi (VITE_USE_MOCKS=false) prati role tho login ayyi test cheyyandi.
Order: F1 lo user screen ki B1, F6 lo import/data-quality screens ki B2 APIs kavali.
