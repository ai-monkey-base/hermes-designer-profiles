# Пилот ScrollTrigger на нативной прокрутке

Один сайт и общий контент «Свет по пути». По умолчанию открывается вариант `?engine=native` с CSS sticky. `?engine=gsap` добавляет согласованный Timeline и pin. Пакет `gsap@3.15.1` закреплён в этом примере и импортируется динамически для B. Текст, порядок глав и CTA общие. [Бриф движения](DESIGN.md).

Команды из checkout студии после `npm ci` и `npm run qa:install`:

```sh
pilot="$PWD/examples/motion-stories/scroll-pilot"
dest="$(mktemp -d "${TMPDIR:-/tmp}/studio-scroll.XXXXXX")"
npm --prefix "$pilot" ci --ignore-scripts
npm --prefix "$pilot" run build -- --outDir "$dest"
review_sources=(--review-source index.html)
for asset in "$dest"/assets/*; do
  review_sources+=(--review-source "assets/${asset##*/}")
done
npm run qa -- --build "$dest" --motion-spec "$pilot/motion-scenes.json" \
  --brief-dir "$pilot" --label p0-native-scroll "${review_sources[@]}"
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$pilot/qa.mjs" "$dest"
```

Штатный QA сверяет активный GSAP в normal и нативный fallback в reduce, публикует кадры и WebM на 1440 и 390 px при прямом и обратном вводе; дополнение проверяет 320 px, фокус после Enter, touch-свайп и очистку pin/transform при смене reduced motion. Свайп в Chromium эмулируется через CDP, физический телефон требуется для оценки ощущаемой плавности. Текущий простой раздел оставляет нативный вариант по умолчанию. [Условия GSAP](https://gsap.com/community/standard-license/).

## Сравнение Lenis

Обе версии запускают одну и ту же GSAP-сцену и дают те же главы, CTA и вложенный список. `?engine=gsap&scroll=native` — нативный скролл, `?engine=gsap&scroll=lenis` — Lenis на desktop с fine pointer и `no-preference`. На touch и в reduce остаётся нативный scroll. `?scroll=lenis` демонстрирует самостоятельный режим `autoRaf` без GSAP.

После сборки выполните:

```sh
npm run qa -- --build "$dest" --motion-spec "$pilot/lenis-scenes.json" \
  --brief-dir "$pilot" --label p1-lenis-swipe "${review_sources[@]}"
evidence_dir="$(mktemp -d "${TMPDIR:-/tmp}/studio-lenis-evidence.XXXXXX")"
PLAYWRIGHT_BROWSERS_PATH=.studio/browsers node "$pilot/qa-lenis.mjs" \
  "$dest" "$evidence_dir" "$pilot/lenis-scenes.json" > "$evidence_dir/lenis-controls.json"
```

Первая команда записывает wheel на desktop, touch-swipe на mobile, обратный жест и normal/reduce. Вторая проверяет якорь с фокусом, PageDown, вложенный список, возврат к Chromium-вкладке с `frozen → active`, переключение media и оба жизненных цикла Lenis. Для обеих сцен она также проверяет, что после одного жеста и остановки прокрутки заголовок и длительность целиком видны ниже плашки, и сохраняет PNG устойчивого состояния и стартового CTA на mobile. Эмуляция в Chromium служит доказательством маршрута ввода. Ощущение инерции и плавность оценивают отдельно на целевых устройствах.
