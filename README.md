# A-Project Admin

Простой офлайн-редактор сборок. Сайт **ничего не публикует** на GitHub.

## Как пользоваться

1. Открой сайт → при необходимости нажми **«1. Загрузить текущее»**.
2. Выбери сборку (или создай новую).
3. Перетащи моды/конфиги в зону загрузки.
4. Нажми **«2. Скачать пакет»**.

В ZIP будет:
- `distribution/` — `catalog/index.json` и `manifests/*.json`
- `upload-to-release/<tag>/` — сами файлы для GitHub Release
- `КАК-ЗАЛИТЬ.txt` — короткая инструкция

Ссылки на файлы собираются сами:

`https://github.com/<owner>/<repo>/releases/download/<id>-<version>/<filename>`

## Дальше у себя

1. Создай Release с тегом как имя папки в `upload-to-release/`.
2. Залей файлы из этой папки в assets релиза.
3. Скопируй `distribution/` в клон Distribution.
4. Подпиши локально:

```powershell
.\tools\sign-distribution.ps1 -DistributionPath D:\Github\A-Project-Distribution
```

5. `git commit` + `git push` JSON вместе с `.sig`.

## Pages

- https://d31v0r.github.io/A-Project-Admin/
- https://codexdev.ru/A-Project-Admin/
