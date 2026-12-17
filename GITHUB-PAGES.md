# Publish AccessRoute from your own terminal

## 1. Use the finished static files in a clean folder

Keep the original IBM project separate. Download the updated `accessroute_source.zip` to Downloads. Extract its contents into a new folder such as `C:\Users\marco\accessroute-pages`. That folder should directly contain `index.html`, `package.json`, `assets`, `data`, `legacy` and `.github`.

Open PowerShell and run:

```powershell
Set-Location "$env:USERPROFILE\accessroute-pages"
Get-Location
Test-Path .\index.html
Test-Path .\.github\workflows\pages.yml
```

Both checks must show `True`. The prompt must be inside `accessroute-pages`, not `C:\Users\marco`.

## 2. Create an empty repository

In GitHub, create a new **public** repository named `accessroute`. Leave “Add a README”, `.gitignore` and license unchecked because the project already includes files.

## 3. Initialize Git in this project folder

```powershell
git init
git rev-parse --show-toplevel
```

The reported root must end in `/accessroute-pages`. If it still says `C:/Users/marco`, stop before adding files.

Then:

```powershell
git add .
git status --short
```

The list should contain only AccessRoute files. It should not contain AppData, Documents, Downloads, personal files or `.env`. Review this list before committing.

```powershell
git commit -m "Add static AccessRoute campus app"
git branch -M main
```

Replace `YOUR_USERNAME` with your GitHub username in the next command:

```powershell
git remote add origin https://github.com/YOUR_USERNAME/accessroute.git
git push -u origin main
```

Git may open your browser to sign in. If a remote already exists, inspect it with `git remote -v` before changing it. If the remote repository contains commits, do not force-push; resolve that situation first.

## 4. Enable Pages

In your repository:

1. Open **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. Open **Actions → Deploy GitHub Pages → Run workflow** and choose `main`.
4. Wait for the build and deployment to finish successfully.

The deployment gives you the live URL. For a repository named `accessroute`, it normally has this form:

```text
https://YOUR_USERNAME.github.io/accessroute/
```

Bookmark the URL. Visitors do not need Node, Python or API keys. Future pushes to `main` automatically run the workflow again. If the first workflow failed because Pages was not enabled yet, enable it and run the workflow again.

## Update later

From the same project folder, after editing files:

```powershell
git add .
git status --short
git commit -m "Update AccessRoute"
git push
```

## About the accidentally initialized home repository

A previous `git init` ran in `C:\Users\marco`, and `git add .` attempted to scan your user folder. Stop that command with Ctrl+C. Do not commit or push from that location. Creating a separate repository inside `accessroute-pages` keeps the project independent. Do not delete the home `.git` folder without checking its history, because Git reported it already existed.
