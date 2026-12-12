# Приёмка Motion P3

Ревизия кандидата `16ca34f8fa4fb7950b060ca4653a3d6853fdc292`. Ревизия отката `3b37631addd76169d867c374d646e421f77f64d0`. Использованы существующие профили, закреплённые инструменты и локальные mock-данные. [Анализ и план](EXECUTION_PLAN.md#p3-из-исследования-motion-инструментов).

## Установка и откат

Четыре роли установлены штатной CLI Hermes 0.23.6 из отдельного чистого checkout. Engine закреплён на `a6d60eda2aa6d0bf59189a79647ca8e35600a141`. Для каждого профиля проверены Source, версия, управляемые файлы, доступные Skills и CLI tools. Действующие роли побайтно сверены с этой поставкой. [Чистая установка](../.studio/p3-requalification.KiKuae/isolated-clean-install.json) · [Рабочий Home](../.studio/p3-requalification.KiKuae/motion-working-install.json).

| Роль | Версия | Сверено файлов |
|---|---|---|
| Director | 0.4.15 | 180 |
| Engineer | 0.4.15 | 191 |
| Critic | 0.4.13 | 23 |
| Visual Designer | 0.2.9 | 21 |

Всего 415 файлов, 56 проверок записей и 21 хеш дерева Skills. Сверка доступна из Git. Контрольная правка управляемого `SOUL.md` в пробном Home дала ожидаемый отказ. [Команда](../README.md#поставка-p3-из-git) · [Отчёт штатной ревизии](../.studio/p3-requalification.KiKuae/motion-versioned-clean.json) · [Контроль изменённых байтов](../.studio/p3-requalification.KiKuae/motion-versioned-tamper.log).

Во втором тестовом Home выполнен штатный переход `3b37631 → 16ca34f → 3b37631`. На обеих операциях совпали хеши четырёх пользовательских конфигов и четырёх локальных навыков. B3 из откатанного checkout повторил QA на том же SHA сборки `a82d8415…`. [Обновление](../.studio/p3-requalification.KiKuae/update.json) · [Откат](../.studio/p3-requalification.KiKuae/motion-versioned-rollback.json) · [Сохранность пользовательских файлов](../.studio/p3-requalification.KiKuae/rollback-user-state.txt) · [Снимок B3 после отката](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-b3-rollback-Pi0W2P/review.json).

## Браузерные проверки

| Сценарий | Что подтверждено | Доказательства |
|---|---|---|
| Scroll Pilot, `cee63e37…` | Native, GSAP с native scroll и та же сцена с Lenis. Колесо на desktop, эмулированный swipe на mobile, прямой и обратный шаг. Шесть WebM, кадры normal/reduce, якорь с фокусом, клавиатура и запросы зависимостей. Первый экран с CTA снят на обеих ширинах до перехода к якорю. | [Снимок](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-scroll-jCeEtV/review.json) · [Управление](../.studio/main-hermes-review-sources/motion-p3-16ca34f/scroll-controls/qa.json) · [Кадры первого экрана](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-scroll-jCeEtV/opening/opening.json) |
| Проба заголовка, `cecd7438…` | Восемь конфигураций обычного заголовка и закреплённого React Bits Split Text. Проверены доступное имя H1, положение CTA, возврат, клавиатура, tap и reduced motion. | [Отчёт и записи](../.studio/main-hermes-review-sources/motion-p3-16ca34f/headline/qa.json) |
| Фасад Ф–01, `e5dc6936…` | Три позы одной модели, открытие 3D, разнос, точный возврат, фокус, два световых сценария, fallback и прерывание движения при смене media. 39 PNG и четыре WebM. | [Снимок со сверенными брифами](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-3d-rDwN3O/review.json) |
| B3, `a82d8415…` | Обычная прикладная цепочка на четырёх ширинах. Тот же SHA после отката. | [Снимок](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-b3-UzHHV8/review.json) |
| B5, `0a23a52f…` | WebGL и статичный fallback проверены на одном SHA. Две отделки при одной геометрии и камере, мобильный постер и размерная схема. | [WebGL](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-b5-ysW0VY/review.json) · [Без WebGL](../.studio/main-hermes-review-sources/motion-p3-16ca34f/p3-motion-b5-static-Hhytby/review.json) · [Пакет отделок](../.studio/main-hermes-review-sources/motion-p3-16ca34f/package-p3-motion-material/ASSETS.md) |

Для нового SHA фасада отдельно выполнен замер Chrome 158 на Mac с аппаратным WebGL. Chrome указал ANGLE Metal и Apple M4 Pro. На desktop `p95` составил 9,2 мс по 288 интервалам, лишних отрисовок в простое 0. Touch проверен в Chromium с эмуляцией мобильного ввода. [Замер на той же сборке](../.studio/main-hermes-review-sources/motion-p3-16ca34f/device/device-profile.json) · [Общий реестр SHA](../.studio/main-hermes-review-sources/motion-p3-16ca34f/verification-index.json).

Для простого атласа сохраняется нативный скролл. Все три ветки дают тот же содержательный переход, а native-ветка обходится без загрузки GSAP и Lenis. В фасаде WebGL открывается по действию и помогает проследить взаимное положение деталей. Статичный маршрут сохраняет те же пояснения и текущую позу при возврате.

## Доступ к снимкам

Закреплённый `review-files` 2.4.2 прочитал манифесты и два PNG из motion-снимков. SHA-256 полученных изображений совпали с опубликованными. Чтение контрольного файла вне корней и запрос записи отклонены. Для контрольной карточки выделен временный read-only экземпляр с корнем только для этого пакета и тремя разрешёнными методами чтения. [Проверка двух кадров и отрицательные пробы](../.studio/p3-requalification.KiKuae/motion-review-scope-current.json).

Первая попытка критика выявила ограничение доставки длинных QA. Шлюз вынес полный результат за пределы разрешённого каталога. Для возобновления опубликованы по 12 частей каждого QA с исходными SHA сборки и отчёта, а также сверенная копия стандарта анимации. Побайтная реконструкция обоих отчётов совпала с их исходными файлами. [Скрипт публикации](../scripts/publish-review-qa-parts.mjs) · [Части для фасада](../.studio/main-hermes-review-sources/motion-p3-16ca34f/qa-full/3d/index.json) · [Части для скролла](../.studio/main-hermes-review-sources/motion-p3-16ca34f/qa-full/scroll/index.json) · [Проверка реконструкции](../.studio/p3-requalification.KiKuae/motion-qa-parts-verified.json).

## Независимый вердикт

На доске `studio-motion-p3-16ca34f` инженер `t_7e558a82` завершил попытку 1 с техническим PASS. Проверка `preview --verify` подтвердила Git SHA, оба SHA сборки, брифы и медиа. Независимая карточка `t_0e52feaf` завершила попытку 4 с **PASS / READY_FOR_REVIEW** после чтения частей QA и обоих первых кадров скролла. Совпали SHA фасада `e5dc69369ca2c413c9d0f8376de72cdc5ccc72b9dfadf8e7892a25c8aeac4718` и скролла `cee63e37ee5e1affd6a3a56501bb32eb5a32b17b87fad40333eb9e8d77f15271`. Журнал рабочего сеанса содержит 20 ответов на вызовы чтения PNG, в том числе два первых кадра. [Инженерный handoff](../.studio/p3-requalification.KiKuae/current-engineer-state.json) · [Карточка критика](../.studio/p3-requalification.KiKuae/current-critic-state.json) · [Сверка вердикта](../.studio/p3-requalification.KiKuae/motion-live-acceptance.json).

В крупном плане критик подтвердил видимость кронштейна, в разнесённой позе — читаемый порядок четырёх слоёв в WebGL и в fallback. В мобильном Scroll Pilot CTA целиком виден рядом с вводным текстом до перехода к якорю. Записи подтверждают смену главы и возврат. Отдельно оценены reduced motion, фокус и управление, а измерение плавности привязано к Mac. Замечание о мгновенном клавиатурном переключении сохранено как вариант отдельной пробы.

Тот же ID критика использован после двух запросов на недостающие доказательства. Исходный конфиг критика восстановлен побайтно. Рабочие Source и Skills после восстановления повторно прошли сверку. [Проверка рабочего Home после ревью](../.studio/p3-requalification.KiKuae/motion-versioned-working.json) · [Подтверждение восстановления](../.studio/p3-requalification.KiKuae/motion-critic-restored.txt).
