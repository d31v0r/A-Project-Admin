# A-Project Admin

Статический инструмент для правки **каталога** и **манифестов** Distribution.
Публикуется на GitHub Pages. Private key и подписи Ed25519 сюда не входят.

## Зачем

1. Импортировать текущий `catalog/index.json` (+ манифесты) с raw GitHub.
2. Редактировать сборки и managed-файлы в удобном UI.
3. Считать SHA-256 локальных файлов (drag-and-drop).
4. Указывать **любой HTTPS URL** для мода/конфига (GitHub Releases, CDN, свой хост).
5. Скачать zip: `catalog/index.json` + `manifests/*.json`.
6. Локально подписать через лаунчер:

```powershell
.\tools\sign-distribution.ps1 -DistributionPath D:\Github\A-Project-Distribution
```

7. Закоммитить JSON вместе с `.sig` в репозиторий Distribution.

## Pages

Settings → Pages → Source: **GitHub Actions**.
После пуша в `main` откроется URL вида `https://<user>.github.io/A-Project-Admin/`.

## Важно

- Не кладите distribution private key на сайт и в этот репозиторий.
- News в админке нет — от ленты в лаунчере отказались.
- Черновик хранится в `localStorage` браузера.
