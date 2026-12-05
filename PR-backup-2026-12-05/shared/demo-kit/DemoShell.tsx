import { useState, type ReactNode } from 'react';
import { DemoToolbar } from '@shared/components/DemoToolbar';
import { HowItWorks } from '@shared/components/HowItWorks';
import { LoadingState } from '@shared/components/StatusViews';
import { SyntheticBanner } from '@shared/components/SyntheticBanner';
import { ToastProvider, useToast, type ToastKind } from '@shared/components/Toast';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Manifest } from '@shared/registry/schema';
import { DemoProvider, useDemoWorld, type DemoProviderProps, type DemoWorldValue } from './DemoProvider';
import { useLifetime } from './useLifetime';

/** "데이터 추가" 결과: 문구(성공 토스트) 또는 문구와 토스트 종류(예: 전제 조건 안내는 'info'). 없으면 기본 성공 문구. */
export type AddResult = string | void | { message: string; kind: ToastKind };

export interface DemoShellProps extends Omit<DemoProviderProps, 'children'> {
  workflow: Manifest['workflow'];
  /** 툴바 "데이터 추가". 문자열을 돌려주면 그 문구로 성공 토스트, `{ message, kind }` 면 그 종류의 토스트를 띄운다. */
  onAdd?: (demo: DemoWorldValue) => Promise<AddResult>;
  children: ReactNode;
}

/** 모든 데모의 공통 틀: 가상 데이터 배너 · 데모 툴바 · How it works · 토스트 · 준비된 뒤의 본문. */
export function DemoShell({ workflow, onAdd, children, ...provider }: DemoShellProps) {
  return (
    <DemoProvider {...provider}>
      <ToastProvider>
        <DemoChrome workflow={workflow} onAdd={onAdd}>
          {children}
        </DemoChrome>
      </ToastProvider>
    </DemoProvider>
  );
}

function DemoChrome({ workflow, onAdd, children }: Pick<DemoShellProps, 'workflow' | 'onAdd' | 'children'>) {
  const demo = useDemoWorld();
  const toast = useToast();
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  // 시드·시나리오가 바뀌거나 화면을 떠난 뒤 늦게 온 "데이터 추가" 결과는 이전 세계의 것이므로 다시 읽기·토스트 없이 버린다.
  const lifetime = useLifetime(demo.api);
  const add = onAdd
    ? async () => {
        const token = lifetime();
        setAdding(true);
        try {
          const result = await onAdd(demo);
          if (token.aborted) return;
          demo.refresh();
          if (result && typeof result === 'object') toast.show(result.message, result.kind);
          else toast.show(result || t('demoKit.added'), 'success');
        } catch {
          if (token.aborted) return;
          toast.show(t('demoKit.addFailed'), 'error');
        } finally {
          setAdding(false);
        }
      }
    : undefined;
  // 재생성·초기화 실패는 제공자가 기록·복구하고, 여기서는 알리기만 한다(처리 안 된 거부 방지).
  // 진행 중에는 두 버튼을 막아 비우기가 겹치지 않게 한다.
  const [rebuilding, setRebuilding] = useState(false);
  const rebuild = (run: () => Promise<void>) => () => {
    setRebuilding(true);
    run()
      .catch(() => toast.show(t('demoKit.rebuildFailed'), 'error'))
      .finally(() => setRebuilding(false));
  };
  return (
    <div className="demo-shell">
      <SyntheticBanner seed={demo.seed} />
      <DemoToolbar
        seed={demo.seed}
        scenario={demo.scenario}
        onSeedChange={demo.setSeed}
        onScenarioChange={demo.setScenario}
        onRegenerate={rebuild(demo.regenerate)}
        onReset={rebuild(demo.reset)}
        onAdd={add ? () => void add() : undefined}
        addDisabled={!demo.ready || adding}
        rebuildDisabled={rebuilding}
      />
      <HowItWorks workflow={workflow} />
      <div className="demo-body">{demo.ready ? children : <LoadingState />}</div>
    </div>
  );
}
