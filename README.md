# 오늘의 포켓몬 뽑기 — 배포 가이드

## 파일 구성
- `index.html` — 실제 앱 (모바일 세로모드 기준 UI)
- `build-pokedex.mjs` — pokedex.json / rarity.json을 생성하는 1회용 Node 스크립트
- `pokedex.json` — 포켓몬 기본 정보(도감번호, 이름, 타입, 이미지 등). build-pokedex.mjs 실행 후 생성됨
- `rarity.json` — 포켓몬(폼별) 레어도 등급. build-pokedex.mjs가 처음 한 번 자동으로 만들어주며, **이후에는 직접 열어서 값을 수정**하면 됩니다

세 파일 모두 `index.html`과 같은 폴더에 있어야 합니다.

## 배포 전 1회만 할 일: 데이터 파일 만들기
GitHub Pages는 정적 파일만 서빙하므로, PokeAPI 호출을 앱이 아니라 **로컬에서 미리 한 번** 해두고
그 결과만 배포합니다. 방문자는 이 정적 파일만 받기 때문에 로딩이 즉시 끝납니다.

```bash
node build-pokedex.mjs
```
- Node.js 18 이상이 필요합니다 (내장 fetch 사용).
- 인터넷이 되는 PC에서 실행하세요 (수 분 정도 걸릴 수 있어요, PokeAPI에 약 2,000회 요청).
- 완료되면 같은 폴더에 `pokedex.json`, `rarity.json`이 생성됩니다.

## 레어도 직접 조정하기 (`rarity.json`)
`rarity.json`은 아래처럼 사람이 읽기 쉬운 배열 형태입니다.

```json
[
  { "formId": 25, "dexNumber": 25, "name": "피카츄", "tier": 3, "tierName": "슈퍼레어" },
  { "formId": 6,  "dexNumber": 6,  "name": "리자몽", "tier": 4, "tierName": "에픽" }
]
```

- `tier` 값만 1(일반)~7(환상)로 바꾸면 바로 반영됩니다.
- 이름(`name`)으로 원하는 포켓몬을 찾아 `tier`만 수정하면 됩니다.
- `build-pokedex.mjs`를 다시 실행해도 **이미 있는 rarity.json은 절대 덮어쓰지 않습니다.** 대신 새로 계산된 값이 `rarity.suggested.json`으로 저장되니, 참고만 하고 필요한 부분만 옮겨 쓰면 안전합니다.
- 등급별 뽑기 확률은 `index.html`의 `DRAW_WEIGHTS` 상수에서 조정할 수 있어요 (현재 고등급일수록 낮게 설정되어 있습니다).
- 이로치(샤이니) 등장 확률은 `SHINY_RATE` 상수 (기본 1%)에서 조정할 수 있습니다.

## GitHub Pages 배포
1. `index.html`, `pokedex.json`, `rarity.json`을 같은 저장소(레포)에 커밋합니다.
2. 저장소 Settings → Pages에서 배포할 브랜치/폴더를 지정합니다.
3. 배포된 URL로 접속하면 두 JSON을 즉시 불러와 로딩 없이 바로 시작됩니다.

## 로컬에서 테스트할 때 주의
`index.html`을 그냥 더블클릭해서 열면(`file://...`) 브라우저 보안 정책 때문에 JSON 파일 fetch가
막힐 수 있습니다. 로컬 테스트 시에는 간단한 서버로 띄워서 확인하세요.

```bash
npx serve .
# 또는
python3 -m http.server
```

## 정적 파일이 없는 경우
`index.html`은 `pokedex.json`을 찾지 못하면 자동으로 PokeAPI에서 직접 데이터를 받아오는 방식으로
대체 동작합니다 (최초 1회 느리게 로딩, 레어도는 자동 계산식 사용). 실제 배포에는 반드시
`pokedex.json` + `rarity.json`을 포함하는 것을 권장합니다.
