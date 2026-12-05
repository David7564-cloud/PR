import { useI18n } from '@shared/i18n/I18nProvider';
import type { Agent, AgentStatus } from '../domain';
import { useAgentName } from './labels';

/**
 * 자체 제작 8×8 픽셀 스프라이트. h=머리, f=얼굴, e=눈, b=몸, .=빈칸.
 * 색은 CSS 의 디자인 토큰에서만 온다(몸 색 = 자리마다 다른 팔레트).
 */
export const SPRITE = ['..hhhh..', '.hhhhhh.', '.ffffff.', '.feffef.', '..ffff..', '.bbbbbb.', 'bbbbbbbb', '.bb..bb.'] as const;
const PIXEL_CLASS: Record<string, string> = { h: 'ao-px-hair', f: 'ao-px-face', e: 'ao-px-eye', b: 'ao-px-body' };
const PX = 4;
const SLOT = 80;

/** 에이전트 4명의 자리. 상태는 모니터 색·작업 중 움직임(SVG)과 아래 목록의 글자로 함께 보인다. */
export function PixelOffice({ agents, statuses }: { agents: Agent[]; statuses: Record<string, AgentStatus> }) {
  const { t } = useI18n();
  const name = useAgentName();
  const ordered = [...agents].sort((a, b) => a.desk - b.desk);
  return (
    <section className="ao-office panel" aria-labelledby="ao-office-h">
      <h2 id="ao-office-h">{t('agentOffice.officeTitle')}</h2>
      <svg className="ao-room" viewBox={`0 0 ${SLOT * 4} 64`} role="img" aria-label={t('agentOffice.officeLabel')}>
        <rect className="ao-floor" x="0" y="50" width={SLOT * 4} height="14" />
        {ordered.map((a) => (
          <g key={a.id} className={`ao-agent ao-pal-${a.palette}`} data-status={statuses[a.id] ?? 'idle'} transform={`translate(${a.desk * SLOT + 16} 8)`}>
            <g className="ao-sprite">
              {SPRITE.flatMap((row, y) =>
                [...row].map((ch, x) =>
                  ch === '.' ? null : <rect key={`${x}-${y}`} className={PIXEL_CLASS[ch]} x={x * PX} y={y * PX} width={PX} height={PX} />,
                ),
              )}
            </g>
            <rect className="ao-desk" x="-4" y="34" width="56" height="8" />
            <rect className="ao-screen" x="36" y="22" width="12" height="12" />
          </g>
        ))}
      </svg>
      <ul className="ao-roster">
        {ordered.map((a) => {
          const status = statuses[a.id] ?? 'idle';
          return (
            <li key={a.id} data-testid="ao-agent" data-agent-id={a.id} data-status={status}>
              <span>{name(a)}</span>
              <span className={`ao-status ao-status-${status}`}>{t(`agentOffice.status.${status}`)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
