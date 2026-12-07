import { useI18n } from '@shared/i18n/I18nProvider';

export interface DataRow { key: string; label: string; cells: readonly string[] }

/** "데이터 표 보기". columns[0] 은 행 머리 열의 머리글이다. 차트와 같은 배열에서 만든 rows 를 받는다. */
export function ChartDataTable({ title, columns, rows }: { title: string; columns: readonly string[]; rows: readonly DataRow[] }) {
  const { t } = useI18n();
  return (
    <details className="chart-data">
      <summary>{t('demoKit.chart.showData')}</summary>
      <div className="chart-data-wrap">
        <table>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
