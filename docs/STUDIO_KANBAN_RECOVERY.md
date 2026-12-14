# Диагностика запуска карточки Design Studio

При продолжении назовите в исходном чате доску, ID корня, круг, решение и ID ожидаемой карточки. Сверьте эти поля с текущим корнем и предшественниками. Для нового круга или отозванного решения действует [проверка актуальности](WORKFLOW.md#раннее-ревью-выразительного-первого-экрана).

## Собрать состояние

Запускайте команды тем же Hermes и с тем же Home, что у Desktop. Укажите актуальные ID в первых двух строках.

```sh
studio_root=t_root
studio_task=t_worker
studio_evidence=$(mktemp -d "${TMPDIR:-/tmp}/studio-kanban.XXXXXX")
hermes kanban --board studio-design show "$studio_root" --json > "$studio_evidence/root.json"
hermes kanban --board studio-design show "$studio_task" --json > "$studio_evidence/task.json"
hermes kanban --board studio-design runs "$studio_task" --json > "$studio_evidence/runs.json"
hermes kanban --board studio-design stats --json > "$studio_evidence/stats.json"
hermes kanban --board studio-design diagnostics --json > "$studio_evidence/diagnostics.json"
hermes kanban --board studio-design dispatch --dry-run --json > "$studio_evidence/dispatch.json"
hermes gateway status --deep > "$studio_evidence/gateway.txt"
printf '%s\n' "$studio_evidence"
```

Для первого claim берите `created` с `payload.status=ready` либо первое `promoted` в ready. В Hermes этой версии у `promoted` в ready поле `payload.status` может отсутствовать. При retry смотрите события после завершения предыдущей попытки. Сохраняйте границы подтверждённого интервала и `run_id`. В отчёте отдельно указывайте события с недоступной отметкой ready.

```sh
jq '{
  status:.task.status,
  block_kind:.task.block_kind,
  launch_events:[.events[] |
    select(.kind | IN("created","promoted","unblocked","claimed","spawned",
      "owner_admitted","worker_bound","heartbeat","worker_lost","crashed","reclaimed","worker_result"))
    | {kind, at:(.created_at | todateiso8601), run_id, status:.payload.status}]
}' "$studio_evidence/task.json"
```

Для событий по попытке откройте `hermes kanban --board studio-design log "$studio_task"` и журнал рабочего gateway в пределах её времени. Сопоставьте ID карточки и попытки. В исходный чат передавайте времена и категорию ошибки, журналы оставляйте локально.

| Наблюдение | Что сообщить и что проверить |
|---|---|
| `ready`, свежего `claimed` нет | «Ожидает запуска» и длительность после ready. Проверьте очередь, capacity и причины из dry-run, затем статус gateway с диспетчером. Возможная выдача в dry-run подтверждает допуск на момент чтения. |
| `blocked / needs_input` либо `todo` с открытым родителем | Укажите вопрос владельцу либо ID незакрытой зависимости. Возобновляйте после решения или закрытия зависимости. |
| `triage` после `block_loop_detected` | Прочитайте последний комментарий и передайте актуальную причину и вопрос в исходный чат. Проверьте событие `decomposed`: автодекомпозиция может изменить граф ожидания. Для исследования сохраните результаты и дождитесь решения владельца. |
| Есть claim, но отсутствует `owner_admitted` или `worker_bound` | Сверьте доступность назначенного профиля, workspace и ошибку gateway для того же `run_id`. Зафиксируйте этап, на котором прекратились события. |
| Worker был привязан | Проверьте последний heartbeat, результат процесса, `worker_lost`, ответ провайдера и историю повторов. В чате отличайте активную работу, сбой и ожидание backoff. |

## Возобновить ту же карточку

1. Повторно прочитайте корень, решение, карточку и последнюю попытку. Продолжайте только в актуальном круге с действующим решением и без работающего исполнителя. Для потерянного или устаревшего запуска приложите фактическое состояние и причину.
2. Для разрешённого `needs_input` либо устранённой причины блокировки примените `hermes kanban --board studio-design unblock "$studio_task" --reason "<подтверждённое решение или устранённая причина>"`. Для повторного блока сначала сверьте последний `block_loop_detected` и появление `decomposed`. При автодекомпозиции остановите незапущенные карточки, которые появились без согласованного решения, и сверьте связи исходной карточки перед её продолжением. Для карточки в `triage` с прежним графом запишите решение владельца и переведите её в `Todo` через Kanban Desktop. Диспетчер проверит зависимости перед выдачей. Для `running` сверяйте owner и heartbeat. Используйте адресный `reclaim` только после установления потери активной попытки.
3. Для зависшего `ready` с устранённой причиной допускается штатный ручной проход. У `dispatch` область действия — вся доска. Сначала `dispatch --dry-run --max 1 --json`: `spawned` должен содержать только ожидаемый ID, а прочие действия прохода должны быть допустимы. Потом `dispatch --max 1 --json` и немедленный readback ID и `run_id`. При конкурирующей карточке дождитесь gateway и продолжайте наблюдать свой ID.
4. Сохраните новые события и доставьте исходному чату результат по тому же корню через штатную подписку. Повторное уведомление читается как обновление состояния той же карточки.

[Штатные команды Hermes v0.23.6](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/user-guide/features/kanban.md#cli-reference) · [Инцидент в «Грани»](GRAN_SESSION_AUDIT.md#3-изменение-требований-не-меняло-работу-до-финального-ревью).

## Отзыв во время работы

Сначала запишите в корень отзыв круга и приостановку продвижения. Заблокируйте затронутые ready/running карточки через штатный Kanban и повторно прочитайте статус и попытку каждой. Для карточки, которая успела завершиться, сохраните хеш и результат как историю отозванного круга и остановите её зависимые карточки. Возобновление начинается с подтверждённого круга на том же корне. Если в теле новой карточки отсутствует `studio_round` с адресом решения, дополните вход до её запуска.

В локальной пробе поздний `complete` со старым ID попытки был отклонён после `block`. Старая сборка осталась `blocked`, дочернее ревью сохранило `todo`, а повторный claim был отклонён.
