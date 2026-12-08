import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const statuses = {
  design: 'В работе',
  review: 'На согласовании',
  ready: 'Завершён',
  paused: 'На паузе',
} as const;

type Status = keyof typeof statuses;
type Project = {
  code: string;
  name: string;
  place: string;
  lead: string;
  status: Status;
  due: string;
  area: number;
  note: string;
};

const projects: Project[] = [
  { code: 'SL–042', name: 'Дом на склоне', place: 'Карелия', lead: 'М. Орлова', status: 'design', due: '2026-12-11', area: 240, note: 'Проверить посадку дома на рельеф и обновить разрез по въездной группе.' },
  { code: 'SL–039', name: 'Павильон у воды', place: 'Тверская область', lead: 'И. Воронов', status: 'review', due: '2026-12-16', area: 96, note: 'Согласовать материал фасада и габариты остекления.' },
  { code: 'SL–038', name: 'Садовый корпус', place: 'Москва', lead: 'А. Крылова', status: 'design', due: '2026-12-22', area: 320, note: 'Обновить схему входов и проверить доступность основного маршрута.' },
  { code: 'SL–034', name: 'Дом в соснах', place: 'Ленинградская область', lead: 'М. Орлова', status: 'ready', due: '2026-11-18', area: 185, note: 'Переданы комплект планов и финальные разрезы.' },
  { code: 'SL–033', name: 'Мастерская на холме', place: 'Владимирская область', lead: 'И. Воронов', status: 'paused', due: '2026-11-25', area: 128, note: 'Работа приостановлена до подтверждения границ участка.' },
  { code: 'SL–030', name: 'Тихий двор', place: 'Казань', lead: 'А. Крылова', status: 'ready', due: '2026-11-07', area: 410, note: 'Комплект выдан, замечания по двору закрыты.' },
];

const number = new Intl.NumberFormat('ru-RU');
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const statusEntries = Object.entries(statuses) as [Status, string][];

function StatusLabel({ state }: { state: Status }) {
  return <span className={`status status--${state}`}><span aria-hidden="true" />{statuses[state]}</span>;
}

function Dashboard() {
  const [period, setPeriod] = useState('all');
  const [status, setStatus] = useState('all');
  const [ascending, setAscending] = useState(true);
  const [failed, setFailed] = useState(() => new URLSearchParams(location.search).get('state') === 'error');
  const [selected, setSelected] = useState<Project | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const visible = projects.filter(project =>
    (period === 'all' || project.due.startsWith(period)) && (status === 'all' || status === project.status),
  ).sort((first, second) => ascending ? first.due.localeCompare(second.due) : second.due.localeCompare(first.due));
  const count = (state: Status) => visible.filter(project => project.status === state).length;
  const active = count('design') + count('review');
  const totalArea = visible.reduce((sum, project) => sum + project.area, 0);

  function reset() {
    setPeriod('all');
    setStatus('all');
  }

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <a className="brand" href="#overview"><span className="brand-mark" aria-hidden="true">≋</span> СЛОЙ</a>
          <nav aria-label="Разделы">
            <a href="#overview">Обзор</a>
            <a href="#projects">Проекты</a>
          </nav>
          <span className="demo"><span aria-hidden="true" />Демо</span>
        </div>
      </header>

      <main className="shell" id="overview">
        <div className="heading">
          <div>
            <p className="overline">Рабочий стол бюро</p>
            <h1 ref={heading} tabIndex={-1}>Обзор проектов<span>.</span></h1>
            <p className="intro">Сроки, согласования и загрузка по портфелю бюро.</p>
          </div>
          <span className="period-note">Ноябрь — декабрь 2026</span>
        </div>

        {failed ? (
          <section className="empty state" aria-labelledby="load-error">
            <p className="overline">Сбой загрузки</p>
            <h2 id="load-error" role="alert">Не удалось загрузить проекты</h2>
            <p>Повторите попытку, чтобы восстановить демонстрационные данные.</p>
            <button type="button" className="button primary" onClick={() => { setFailed(false); heading.current?.focus(); }}>Повторить</button>
          </section>
        ) : (
          <>
            <section className="summary" aria-label="Сводка">
              <div className="metrics" aria-label="Показатели выбранных проектов">
                <article className="metric metric-primary"><h2>В активной работе</h2><p data-testid="active-count">{number.format(active)}</p><span>В работе и на согласовании</span></article>
                <article className="metric"><h2>На согласовании</h2><p>{number.format(count('review'))}</p><span>Ожидают решения</span></article>
                <article className="metric"><h2>Площадь портфеля</h2><p>{number.format(totalArea)} <small>м²</small></p><span>По выбранным проектам</span></article>
              </div>
              <section className="distribution" aria-labelledby="distribution-title">
                <h2 id="distribution-title">Статусы</h2>
                <ul>
                  {statusEntries.map(([key, label]) => (
                    <li key={key}>
                      <span>{label}</span>
                      <span className="track" aria-hidden="true"><span className={`bar bar--${key}`} style={{ width: `${visible.length ? count(key) / visible.length * 100 : 0}%` }} /></span>
                      <span>{count(key)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </section>

            <section className="registry" id="projects" aria-labelledby="projects-title">
              <div className="registry-heading">
                <div><h2 id="projects-title">Реестр проектов</h2><p role="status">Показано {visible.length} из {projects.length}</p></div>
                <div className="filters">
                  <div><label htmlFor="period-filter">Срок</label><select id="period-filter" value={period} onChange={event => setPeriod(event.target.value)}><option value="all">Все даты</option><option value="2026-11">Ноябрь</option><option value="2026-12">Декабрь</option></select></div>
                  <div><label htmlFor="status-filter">Статус</label><select id="status-filter" value={status} onChange={event => setStatus(event.target.value)}><option value="all">Все статусы</option>{statusEntries.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></div>
                  <button type="button" className="button reset" disabled={period === 'all' && status === 'all'} onClick={reset}>Сбросить</button>
                </div>
              </div>

              {visible.length ? (
                <table>
                  <thead><tr><th scope="col">Проект</th><th scope="col" className="wide">Руководитель</th><th scope="col" className="wide">Статус</th><th scope="col" aria-sort={ascending ? 'ascending' : 'descending'}><button type="button" className="sort" onClick={() => setAscending(value => !value)}>Срок <span aria-hidden="true">{ascending ? '↑' : '↓'}</span></button></th></tr></thead>
                  <tbody>{visible.map(project => (
                    <tr key={project.code}>
                      <th scope="row">
                        <button className="project" type="button" onClick={event => { opener.current = event.currentTarget; setSelected(project); drawer.current?.showModal(); }}>
                          <span>{project.name} <i aria-hidden="true">↗</i></span><small>{project.code} · {project.place}</small>
                        </button>
                        <div className="compact"><StatusLabel state={project.status} /></div>
                      </th>
                      <td className="wide">{project.lead}</td>
                      <td className="wide"><StatusLabel state={project.status} /></td>
                      <td><time dateTime={project.due}>{date.format(new Date(project.due))}</time></td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : (
                <div className="empty"><h3>Проекты не найдены</h3><p>Выберите другой статус или срок.</p><button className="button" type="button" onClick={reset}>Сбросить фильтры</button></div>
              )}
            </section>
          </>
        )}
      </main>

      <dialog ref={drawer} aria-labelledby="project-title" onClose={() => opener.current?.focus()}>
        <div className="drawer-header"><p className="overline">Карточка проекта</p><button type="button" autoFocus className="button" onClick={() => drawer.current?.close()}>Закрыть</button></div>
        {selected && <>
          <h2 id="project-title">{selected.name}</h2>
          <p className="drawer-subtitle">{selected.code} · {selected.place}</p>
          <StatusLabel state={selected.status} />
          <dl><div><dt>Руководитель</dt><dd>{selected.lead}</dd></div><div><dt>Площадь</dt><dd>{number.format(selected.area)} м²</dd></div><div><dt>Срок</dt><dd>{date.format(new Date(selected.due))} 2026</dd></div></dl>
          <h3>Следующий шаг</h3><p>{selected.note}</p>
        </>}
      </dialog>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Dashboard />);
