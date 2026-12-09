# A-Project Admin

Статический **офлайн-редактор** каталога и манифестов Distribution.
Сайт **ничего не публикует** в GitHub и не имеет доступа к сборкам.

## Модель безопасности

| Делает сайт | Не делает сайт |
|-------------|----------------|
| Читает публичный raw JSON (импорт) | Запись в Distribution / Releases |
| Правит данные только в браузере | Хранение private keys |
| Считает SHA-256 локальных файлов | Подпись Ed25519 |
| Отдаёт ZIP на скачивание | Любой API / backend / токены |

Случайный посетитель может потыкать UI у себя в браузере и скачать свой ZIP — но **не может** изменить твой Distribution, пока ты сам не закоммитишь подписанные файлы с своей машины.

## Рабочий цикл

1. Открыть Pages / `index.html`.
2. «Загрузить с GitHub» — подтянуть текущий каталог + манифесты (только чтение).
3. Поправить сборки, перетащить файлы для SHA-256, проставить любые HTTPS URL.
4. «Скачать ZIP» → `catalog/` + `manifests/` **без** `.sig`.
5. Локально подписать:

```powershell
.\tools\sign-distribution.ps1 -DistributionPath D:\Github\A-Project-Distribution
```

6. Сам закоммитить JSON + `.sig` в `A-Project-Distribution` и при необходимости залить бинарники в Releases/CDN.

## Pages

Settings → Pages → Source: **Deploy from a branch** → `main` / `/ (root)`.

- `https://d31v0r.github.io/A-Project-Admin/`
- `https://codexdev.ru/A-Project-Admin/` (если custom domain на Pages)

## Важно

- Private key Distribution / updater **никогда** не класть в этот репозиторий и на Pages.
- News в админке нет.
- Черновик — только `localStorage` этого браузера.
