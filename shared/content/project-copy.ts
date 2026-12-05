import type { Localized } from '@shared/registry/schema';
export const projectCopy: Record<string, {summary:Localized;problem:Localized;role:Localized}> = {
  "launch-calendar": {
    "summary": {
      "ko": "흩어진 출시 정보를 한곳에 모아 일정 관리 업무를 자동화합니다.",
      "en": "Consolidate scattered release information and automate schedule management."
    },
    "problem": {
      "ko": "출시 일정의 누락과 중복",
      "en": "Missing and duplicate release dates"
    },
    "role": {
      "ko": "일정 단계·카드 항목 및 자동화 흐름 설계",
      "en": "Designed schedule stages, card fields and automation flow"
    }
  },
  "partner-outreach": {
    "summary": {
      "ko": "신규 파트너 후보 발굴부터 연락과 후속 관리까지 체계화합니다.",
      "en": "Structure partner discovery, outreach and follow-up."
    },
    "problem": {
      "ko": "수동 후보 탐색, 중복 연락 및 반송 주소 관리",
      "en": "Manual lead discovery, duplicate outreach and bounced addresses"
    },
    "role": {
      "ko": "후보 수집·기존 파트너 제외·연락 및 추적 흐름 설계",
      "en": "Designed discovery, exclusion, outreach and tracking"
    }
  },
  "revenue-analytics": {
    "summary": {
      "ko": "채널별 매출을 통합해 집계와 비교 분석을 자동화합니다.",
      "en": "Consolidate channel revenue and automate aggregation and comparison."
    },
    "problem": {
      "ko": "분산된 매출 데이터의 수작업 집계 및 누락 확인",
      "en": "Manual aggregation and missing-data checks"
    },
    "role": {
      "ko": "사업 지표 정의 및 수집·검증·적재 흐름 설계",
      "en": "Defined metrics and designed collection, validation and loading"
    }
  },
  "market-watch": {
    "summary": {
      "ko": "외부 채널의 순위 변화와 취급 여부를 비교해 일일 리포트로 정리합니다.",
      "en": "Compare external rankings and catalog coverage in daily reports."
    },
    "problem": {
      "ko": "매일 수동으로 순위와 취급 여부를 확인하는 업무",
      "en": "Daily manual rank and catalog checks"
    },
    "role": {
      "ko": "수집·리포트 흐름 및 실패 감시 기준 설계",
      "en": "Designed collection, reporting and failure-monitoring rules"
    }
  },
  "agent-office": {
    "summary": {
      "ko": "업무 지시를 프로젝트와 역할에 배정하고 승인 후 실행하는 흐름을 설계했습니다.",
      "en": "Designed a workflow for assigning tasks to projects and roles before human-approved execution."
    },
    "problem": {
      "ko": "프로젝트 탐색과 AI 실행 통제의 어려움",
      "en": "Difficulty locating projects and controlling AI execution"
    },
    "role": {
      "ko": "프로젝트 배정·역할 구성·사람 승인 기준 설계",
      "en": "Designed routing, roles and human approval criteria"
    }
  },
  "partner-landing": {
    "summary": {
      "ko": "프로그램 소개부터 신청, 추천 경로 및 전환 추적까지 연결합니다.",
      "en": "Connect program information, applications, referrals and conversion tracking."
    },
    "problem": {
      "ko": "신청 전 정보 부족과 유입 경로 파악의 어려움",
      "en": "Limited program information and unclear referral sources"
    },
    "role": {
      "ko": "다국어 랜딩·추천 코드·QR 및 통계 기획",
      "en": "Planned multilingual landing, referral codes, QR and analytics"
    }
  },
  "design-review-skill": {
    "summary": {
      "ko": "AI 디자인 검수의 순서와 완료 기준을 표준화한 사례입니다.",
      "en": "A case study standardizing AI design review steps and completion criteria."
    },
    "problem": {
      "ko": "검수 기준 불일치와 접근성·반응형 항목 누락",
      "en": "Inconsistent reviews and missed accessibility or responsive checks"
    },
    "role": {
      "ko": "검수 단계·보고서 형식·수정 전 승인 기준 설계",
      "en": "Defined review steps, report format and approval criteria"
    }
  },
  "candidate-grading-design": {
    "summary": {
      "ko": "후보 평가 항목을 점수화하고 AI가 등급과 근거를 제안하는 흐름을 설계했습니다.",
      "en": "Designed scoring and AI-assisted grade suggestions with supporting reasons."
    },
    "problem": {
      "ko": "자유 서술 위주의 평가로 후보 비교가 어려운 문제",
      "en": "Free-text evaluations are difficult to compare"
    },
    "role": {
      "ko": "평가 항목·점수화 방식·AI 참고 등급 흐름 설계",
      "en": "Defined evaluation criteria, scoring and advisory grade flow"
    }
  }
};
