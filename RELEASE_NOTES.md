# LyriCast v3.4.3 — Release Notes

### 📖 Переводы Библии и справочники
- исправлен приоритет перевода Библии, сброс ручного выбора при смене локали и изоляция поиска песен, чтобы синхронизация локализации соответствовала требованиям S4–S5
- contain book titles within grid cards
- add song version preference and improve Bible preview and navigation
- add monthly startup themes and fix Bible readiness and presenter keys
- Добавлены соседние стихи и настройки прозрачности для превью и трансляции Библии
- Исправить поиск с гомоглифами, обрезку фрагментов по ширине и tooltip названия, чтобы корректно находить и показывать результаты Библии и песен

### 🔍 Поиск и навигация
- show native startup error dialog with 30s worker timeout and auto-ensure songs.search column

### 🚀 Новые возможности
- add custom main window chrome
- Добавлен раздел Песни2 с Pixi и исправлен запуск NDI
- Объединены изменения «Переработать анимацию снежинок: слои, естественная физика, случайная интенсивность и реакция на мышь» для реализации декомпозированной задачи
- add NDI quality profiles, refresh connected displays and fix settings layout
- improve slide editing and NDI casting
- Настроена инфраструктура Playwright Electron API и изоляция тестового профиля, чтобы обеспечить воспроизводимый запуск e2e-тестов без изменения данных пользователя

### 🛠 Исправления и оптимизация
- route casting channels to assigned displays and enable stage output
- stabilize slide editor, media playback and casting
- refine Pixi text editing and slide previews for v3.1.0
- stabilize dev startup and package Windows x64
- stabilize text fitting during edits and resize

### 📝 Прочие изменения
- update logo and application icons
- update dev start script
