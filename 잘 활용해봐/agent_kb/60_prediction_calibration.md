# 예측 조회수와 보정 방법

대본 점수로 예측 조회수를 먼저 내고, 실제 성과와의 차이로 예측식을 고쳐 나가는 절차다.
**지금의 계수는 전부 검증 전 초기값이다.** 영상이 쌓일수록 아래 3단계로 바뀐다.

## 0. 먼저 알아둘 한계

- 쇼츠 조회수는 소수의 영상이 크게 터지는 분포다. 평균이 아니라 **중앙값**과 **로그 스케일**로 다룬다.
- 조회수에는 대본 밖의 요인이 크다(업로드 시점, 유입 경로, 알고리즘 변동, 편집, 썸네일 첫 프레임). 점수가 설명하는 부분은 일부다.
- 그래서 예측은 한 숫자가 아니라 **범위(low / mid / high)** 로 낸다.
- 비교는 항상 **게시 후 같은 경과 시간**끼리 한다(24시간, 7일, 28일). 기본 예측 기준은 7일이다.
- 성공 영상 한 편의 특징을 공식으로 만들지 않는다. 같은 가설이 여러 영상에서 반복되는지 본다.
- 관측 사실, 해석, 다음 실험 제안을 구분해서 출력한다.

## 1. 예측식

```
log10(mid) = baseline_log + type_offset + slope × (score − 70) / 10
low  = mid ÷ spread
high = mid × spread
```

| 값 | 의미 | 초기값 | 근거 |
|---|---|---|---|
| `baseline_log` | 채널의 최근 영상 7일 조회수 **중앙값**의 log10 | API로 최근 20개를 가져와 계산 | 데이터 |
| `type_offset` | 콘텐츠 유형별 보정 | 전부 0 | 데이터가 쌓이면 유형별 잔차 평균 |
| `slope` | 점수 10점당 log10 변화 | 0.30 (10점 오르면 약 2배) | **가정** |
| `spread` | 범위 배수 | 4 (mid의 1/4 ~ 4배) | **가정**. 초기에는 넓게 |
| `score` | `40_scoring_rubric.json` 총점 | | |

상한 규칙: 대중성 항목이 절반 미만이면 `high`를 10만으로 자른다(가설).

API 연결 전 임시 기준: `baseline_log`를 모르면 사용자의 단계 기준으로만 말한다(S → 100만 도전, A → 10만 목표, B → 1만~10만). 숫자 범위는 내지 않는다.

### 계산 예시

채널 최근 중앙값이 2만(log 4.30), 유형 보정 0, 점수 87점이면:

```
log10(mid) = 4.30 + 0 + 0.30 × (87 − 70) / 10 = 4.81  →  mid ≈ 6만 5천
low ≈ 1만 6천, high ≈ 26만
```

## 2. 기록 형식

영상마다 한 줄씩 남긴다. 예측은 **업로드 전에 고정**하고 나중에 고치지 않는다.

```json
{
  "video_id": "",
  "channel": "danchukki",
  "content_type": "도전자형",
  "hook_type": "순위 + 가격",
  "title": "",
  "first_sentence": "",
  "duration_sec": null,
  "uploaded_at": "",
  "rubric_version": "0.1.0",
  "rubric_items": {"A1": 7, "A2": 4},
  "rubric_total": 87,
  "gates_failed": [],
  "prediction": {"model_version": "0.1.0", "low": 16000, "mid": 65000, "high": 260000, "locked_at": ""},
  "actual": {"views_24h": null, "views_7d": null, "views_28d": null,
             "stayed_to_watch_pct": null, "avg_view_pct": null, "avg_view_sec": null,
             "likes": null, "comments": null, "shares": null, "subs_gained": null},
  "manual_inputs": {"stayed_to_watch_source": "YouTube Studio 수동 입력", "entered_at": ""},
  "error_log10": null,
  "within_range": null,
  "experiment": {"hypothesis": "", "changed": "", "kept": "", "compare_to": ""},
  "retro": {"observed": "", "interpretation": "", "next_action": ""}
}
```

- `error_log10 = log10(actual_7d / predicted_mid)`. +0.3이면 실제가 예측의 2배, −0.3이면 절반.
- `within_range`: 실제값이 low~high 안에 들어왔는지.
- "계속 시청함" 비율은 API에서 안 나올 수 있다. 수동 입력으로 두고 API 값과 구분한다.
- 0과 null(데이터 없음)을 구분한다.

## 3. 보정 단계

데이터 수에 따라 고치는 범위를 넓힌다. 적은 데이터로 가중치를 건드리면 우연에 맞추게 된다.

| 누적 영상 수 (채널별) | 고치는 것 | 방법 |
|---|---|---|
| 0~9개 | `baseline_log`만 | 최근 영상 중앙값으로 갱신 |
| 10~19개 | + `type_offset`, `spread` | 유형별 `error_log10` 평균을 절반만 반영(수축). `spread`는 오차의 80% 구간에 맞춤 |
| 20~39개 | + `slope` | 점수와 log 조회수의 단순 회귀. 기울기가 0과 구별되지 않으면 점수표 자체를 의심한다 |
| 40개 이상 | + 항목별 가중치 | 카테고리 점수(A~F)를 설명 변수로 릿지 회귀. 결과를 반영해 `build_rubric.py`의 만점을 조정하고 `rubric_version`을 올린다 |

매 단계에서 확인할 것:

- **적중률**: 실제값이 범위 안에 든 비율. 80%보다 낮으면 `spread`를 넓히고, 95%보다 높으면 좁힌다.
- **평균 절대 오차**(log 기준): 이 값이 줄어드는지가 예측이 정교해지는지의 기준이다.
- **편향**: `error_log10`의 평균이 0에서 멀면 `baseline_log`가 낡은 것이다.

## 4. 점수표 자체를 고치는 신호

- 점수가 높은데 계속 저조한 유형이 있다 → 그 유형에서 높게 주는 항목이 실제로는 효과가 없다.
- 점수가 낮은데 터진 영상이 있다 → 점수표에 없는 요인이 있다. 회고에 적고, 두 번 이상 반복되면 항목으로 추가한다.
- 특정 항목이 모든 대본에서 만점이다 → 변별력이 없으니 기준을 올리거나 배점을 줄인다.
- "계속 시청함" 비율은 훅 항목(B)과, 평균 시청 비율은 구조 항목(C)과 따로 비교한다. 훅 문제와 중반 이탈 문제를 구분할 수 있다.

## 5. 실험 원칙

- 한 번에 한두 가지만 바꾼다. 제목, 첫 3초, 길이를 한꺼번에 바꾸면 무엇이 효과였는지 알 수 없다.
- 영상마다 가설을 하나 적는다. 예: "결말을 숨긴 첫 문장이 '계속 시청함' 비율에서 유리하다."
- 비교 대상 영상을 미리 정한다(같은 유형, 비슷한 길이).
- 결과는 "확정"이 아니라 "지지 / 반박 / 보류"로 적는다.

## 6. 회고 출력 형식 (업로드 7일 뒤)

1. 관측: 예측 범위, 실제값, 오차, 범위 적중 여부
2. 지표: 계속 시청함, 평균 시청 비율, 이탈이 큰 구간
3. 해석: 가능한 원인과 각각의 근거. 단정하지 않는다
4. 점수표 점검: 어느 항목 점수가 실제와 어긋났나
5. 다음 영상에서 바꿀 한 가지와 유지할 것
6. 신뢰 수준과 한계

나쁜 예: "후킹이 약해서 실패했습니다."
좋은 예: "비교 영상보다 계속 시청함 비율이 낮았습니다. 제목 유형과 첫 화면이 함께 달랐으므로 후킹이 원인이라고 확정할 수 없습니다. 다음 영상에서는 첫 화면 유형을 유지하고 제목 유형만 바꿔 봅니다."

## 7. 참고 구현 (Python)

```python
import math, statistics

def baseline_log(recent_views_7d):
    return math.log10(statistics.median(recent_views_7d))

def predict(score, base_log, type_offset=0.0, slope=0.30, spread=4.0, popular_enough=True):
    mid = 10 ** (base_log + type_offset + slope * (score - 70) / 10)
    low, high = mid / spread, mid * spread
    if not popular_enough:            # 대중성 항목이 절반 미만
        high = min(high, 100_000)
        mid = min(mid, high)
    return round(low), round(mid), round(high)

def error_log10(actual, predicted_mid):
    return math.log10(actual / predicted_mid)

def update_type_offset(errors, shrink=0.5):
    """같은 유형 영상들의 오차 평균을 절반만 반영한다."""
    return shrink * statistics.mean(errors) if errors else 0.0
```
