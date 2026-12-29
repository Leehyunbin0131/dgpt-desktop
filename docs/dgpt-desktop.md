# D:GPT for Desktop

[Paseo](https://github.com/getpaseo/paseo) 소스를 바탕으로 만드는 별도의 데스크톱 앱입니다. 에이전트는 D:GPT CLI(`dgpt`) 하나만 연결합니다. Paseo의 포크나 기여용 저장소가 아니며, Paseo와 대구대학교의 공식 제품도 아닙니다.

## 원칙

- **다른 프로바이더는 지우지 않고 숨깁니다.** 파일을 지우면 Paseo 새 버전을 병합할 때마다 충돌합니다.
- **우리 코드는 새 파일에 둡니다.** Paseo 파일에는 연결에 필요한 최소한만 고칩니다.
- **Paseo 이름과 로고는 제품에 쓰지 않습니다.** 출처를 밝히는 문장에만 씁니다.
- **화면에 보이지 않는 이름은 그대로 둡니다.** `@getpaseo/*`, `PASEO_*` 환경 변수, `paseo.json`, 컴포넌트 이름이 여기에 듭니다. 바꾸면 병합 충돌만 늘어납니다.

## 이름과 주소

값은 `packages/protocol/src/brand.ts`와 `packages/desktop/electron-builder.yml`에 있습니다. 데스크톱 스크립트가 쓰는 파일 이름은 `packages/desktop/scripts/package-names.js`에 있습니다. Paseo와 같은 컴퓨터에 설치해도 서로 겹치지 않게 골랐습니다.

| 항목                        | 값                                                       |
| --------------------------- | -------------------------------------------------------- |
| 제품 이름                   | `D:GPT for Desktop`                                      |
| 앱 안에서 쓰는 이름         | `D:GPT`                                                  |
| 파일 이름(macOS, Windows)   | `DGPT for Desktop` (`:`는 파일 이름에 쓸 수 없음)        |
| 명령어, Linux 실행 파일     | `dgpt-desktop`                                           |
| 앱 ID                       | `io.github.leehyunbin0131.dgpt-desktop`                  |
| 데이터 폴더                 | `~/.dgpt-desktop`                                        |
| 앱 설정 폴더(Linux)         | `~/.config/dgpt-desktop`                                 |
| 데몬 포트                   | `4783` (Paseo는 `6767`)                                  |
| 링크                        | `dgpt-desktop://`                                        |
| 업데이트, 릴리스 노트, 신고 | `Leehyunbin0131/dgpt-desktop` (저장소가 공개되어야 동작) |
| 오케스트레이션 스킬         | `dgpt-desktop`, `dgpt-desktop-*`                         |

정식 이름은 설치 프로그램, 릴리즈, 문서에 씁니다. 창 제목, 메뉴, 안내 문구처럼 앱이 보여 주는 이름은 `D:GPT`입니다. 스킬은 에이전트가 D:GPT CLI와 헷갈리지 않도록 정식 이름을 씁니다.

문구는 `scripts/brand/rebrand.mjs`가 한꺼번에 바꿉니다. `--check`는 코드에 직접 그린 Paseo 로고도 찾습니다. 우리 문구에서 Paseo 자체를 가리킬 때는 `upstream Paseo`라고 씁니다. 그러면 스크립트가 건드리지 않습니다. 아이콘은 `scripts/brand/build-icons.mjs`가 D:GPT 로고로 모두 다시 그립니다.

앱 이름이나 `packages/app/app.config.js`를 바꾼 뒤에는 `npx expo export --clear`로 Metro 캐시를 비우고 빌드합니다. 그러지 않으면 예전 이름이 화면 번들에 남습니다.

### 숨긴 기능

Paseo가 운영하는 서버나 문서에 기대는 기능입니다. 지우지 않고 숨겼습니다.

| 기능                     | 다시 켜는 방법                                                    |
| ------------------------ | ----------------------------------------------------------------- |
| 릴레이로 원격 연결       | `config.json`의 `daemon.relay.endpoint`에 우리 릴레이 주소를 넣음 |
| 플러그인 갤러리 둘러보기 | 환경 변수 `PASEO_PLUGIN_REGISTRY`에 레지스트리 주소를 넣음        |
| 휴대폰 앱 안내           | `brand.ts`의 `HAS_MOBILE_APP`                                     |
| 도움말 문서 링크         | `brand.ts`의 `docsUrl`                                            |
| Hub 명령                 | `packages/cli/src/cli.ts`에서 숨김 해제                           |
| 다른 내장 프로바이더     | `config.json`의 `agents.providers.<id>.enabled: true`             |
| 서드파티 프로바이더 추가 | `packages/app/src/dgpt/config.ts`의 `ALLOW_THIRD_PARTY_PROVIDERS` |

`packages/website`, `nix/`, `docker/`, `assets/brand/`, 번역된 README는 Paseo의 것을 그대로 두었습니다. 제품에는 들어가지 않습니다.

## Paseo 새 버전 받기

`vendor/paseo` 브랜치에는 Paseo 정식 버전의 소스가 버전마다 커밋 하나로 들어갑니다. 이 브랜치에서는 아무것도 고치지 않습니다.

```bash
V=v0.22.4   # 받을 버전
git fetch --depth 1 --no-tags https://github.com/getpaseo/paseo.git "refs/tags/$V"
TREE=$(git rev-parse 'FETCH_HEAD^{tree}')
COMMIT=$(git commit-tree "$TREE" -p vendor/paseo -m "vendor: import Paseo $V")
git branch -f vendor/paseo "$COMMIT"
git switch main && git merge vendor/paseo
node scripts/brand/rebrand.mjs           # 새로 들어온 문구의 이름 바꾸기
node scripts/brand/rebrand.mjs --check   # 남은 이름이 없는지 확인
```

- 문구 때문에 충돌하면 Paseo 쪽을 받고 `rebrand.mjs`를 다시 실행합니다.
- `README.md`, `NOTICE`, `docs/releases.md`, 아이콘은 우리 쪽을 남깁니다.
- 바뀐 문구를 인용하는 테스트가 실패하면 `node scripts/brand/rebrand.mjs <테스트 파일>`로 그 파일만 바꿉니다.
- `NOTICE`에 적힌 Paseo 버전을 고칩니다.

현재 기준은 v0.22.3(`065d94f59e1d684b2290a5cd95860081164ada4e`)입니다.

## 라이선스

Paseo는 Apache License 2.0입니다. 배포할 때 다음을 지킵니다.

- `LICENSE`와 저작권 표시를 유지합니다.
- 수정한 Paseo 파일에는 수정했다는 표시를 남깁니다. `NOTICE`가 이 역할을 하고, `LICENSE`와 함께 앱에 들어갑니다.
- 동봉하는 `dgpt`의 라이선스도 함께 넣습니다.

## 확인된 사실 (2026-12-22)

수정하지 않은 Paseo 0.22.3과 `dgpt` 1.11.0으로 웹 화면과 Linux 설치형 앱에서 확인했습니다.

| 항목                                   | 결과                                                     |
| -------------------------------------- | -------------------------------------------------------- |
| 모델 목록, 스트리밍, 버그 수정 작업    | 동작                                                     |
| 중단                                   | 0.2초 만에 멈추고 셸 자식 프로세스도 종료                |
| 데몬 재시작 후 이어가기                | 동작                                                     |
| CLI 세션 가져오기                      | 동작, 같은 세션 파일에 이어서 기록                       |
| `dgpt` 내장 서브에이전트(`Agent` 도구) | 하위 에이전트로 표시. `dgpt`에서 내장 도구를 빼면 달라짐 |
| 내장 터미널, 변경 내용 화면            | 동작                                                     |
| 승인 단계                              | 없음. `dgpt`가 명령을 묻지 않고 실행                     |
| API 키가 없을 때                       | 모델 0개, 프롬프트는 "No API key found" 오류             |

아직 확인하지 않은 것: macOS, Windows 트레이, 턴별 변경 검토. (Windows x64 패키징·실기 스모크·동봉 `dgpt.cmd` 실행은 2026-12-23 확인 완료.)

`dgpt` 프로바이더는 기본값으로 등록되어 있어 별도 `config.json` 없이 동작합니다. 기본 터미널 프로필도 `dgpt` 하나만 노출합니다. 다른 내장 프로바이더(`claude`, `codex`, `copilot`, `opencode`, `pi`, `omp`)는 기본 비활성 상태이며 스냅샷에서 숨깁니다. `opencode`가 꺼져 있으면 `OpenCodeBridge`를 시작하지 않고 사용자 OpenCode 설정 폴더에도 쓰지 않습니다.

API 키(`sk-dgpt-...`)는 첫 실행 안내의 D:GPT 연결 단계나 설정 → D:GPT 화면에서 입력합니다. 데몬이 게이트웨이(`GET /v1/models`)로 키를 검증한 뒤 `~/.dgpt/agent/auth.json`에 `0600` 권한으로 저장하고 모델 목록을 다시 불러옵니다. `dgpt`의 설정 폴더, 세션 폴더, 게이트웨이 주소는 환경 변수 `DGPT_CODING_AGENT_DIR`, `DGPT_CODING_AGENT_SESSION_DIR`, `DGPT_API_BASE_URL`로 바꿉니다. `PI_`로 시작하는 이름은 듣지 않습니다.

## 창 닫기와 종료

Windows와 Linux에서는 마지막 창을 닫으면 창을 숨기고 트레이 아이콘을 띄웁니다. 앱과 데몬이 그대로 살아 있어 에이전트가 하던 작업을 계속합니다. 트레이 아이콘을 누르거나 앱을 다시 실행하면 숨긴 창이 돌아옵니다. 트레이 메뉴의 Quit으로 종료하면 데몬도 멈춥니다. 코드는 `packages/desktop/src/window/background-mode.ts`에 있습니다.

- 창을 없애지 않고 숨기는 이유는 알림입니다. 작업 완료 알림은 화면 쪽 코드가 보내므로 창이 없으면 오지 않습니다.
- 이미 숨긴 창에 온 닫기 요청은 종료로 처리합니다. Windows 설치 프로그램이 업데이트 전에 보내는 요청이 여기에 듭니다.
- 확장 없는 GNOME처럼 트레이가 없는 환경에서는 아이콘이 보이지 않습니다. 앱을 다시 실행하면 창이 돌아옵니다. 완전히 끄려면 아래 설정을 끄고 창을 닫습니다.
- macOS는 원래 창을 닫아도 앱이 Dock에 남으므로 바꾸지 않았습니다.

| 설정                              | 기본값 | 역할                                         |
| --------------------------------- | ------ | -------------------------------------------- |
| 일반 → 창을 닫아도 계속 실행      | 켜짐   | 끄면 마지막 창을 닫을 때 앱을 종료함         |
| 데몬 → 종료 후에도 데몬 계속 실행 | 꺼짐   | 켜면 앱을 완전히 종료해도 데몬은 계속 실행함 |

## 빌드

수정하지 않은 v0.22.3 소스가 이 저장소에서 빌드되고, 만든 앱에서 `dgpt` 답변까지 받는 것을 확인했습니다(2026-12-22, Linux x64, 설치 포함 6분 35초).

```bash
npm ci
npm run build:desktop -- --publish never --linux dir --x64
```

데스크톱 패키징(`after-pack.js`)은 대상 플랫폼·아키텍처용 `Leehyunbin0131/dgpt-cli`(`v2.0.1`) 릴리즈 아카이브의 `SHA256SUMS`와 파일 매니페스트를 검증해 `<resources>/dgpt/`에 동봉하고, 내장 터미널용 심(`<resources>/bin/dgpt` 또는 `dgpt.cmd`)과 라이선스(`LICENSE-dgpt`, `LICENSE-dgpt-pi-MIT`)를 함께 넣습니다. 데몬은 동봉된 실행 파일을 우선 찾고, 개발 환경에서는 `DGPT_COMMAND`·`DGPT_BIN` 또는 `PATH`의 `dgpt`를 씁니다.

- 미리 스테이징: `npm run stage:dgpt --workspace=@getpaseo/desktop -- --platform <os> --arch <arch>`
- 동봉 건너뛰기(개발 전용): `DGPT_SKIP_BUNDLE=1`
- 자동 다운로드 끄기(오프라인 패키징): `DGPT_AUTO_STAGE=0`
- 미검증 로컬 `dgpt` 빌드 허용: `DGPT_ALLOW_UNVERIFIED_STAGE=1`

결과는 `packages/desktop/release/linux-unpacked`에 생깁니다. NixOS에서는 두 명령과 앱 실행 모두 FHS 환경 안에서 해야 합니다.

## 배포

`v0.22.5` 같은 태그를 푸시하면 `.github/workflows/dgpt-desktop-release.yml`이 버전과 코드를 검사한 뒤 Linux와 Windows 설치 파일을 만들고, 스모크 테스트를 통과하면 GitHub Releases에 공개합니다. 검사가 하나라도 실패하면 릴리즈 초안도 만들지 않습니다. main에 병합하는 것만으로는 릴리즈하지 않습니다. 태그를 푸시하기 전에 다음을 커밋합니다.

- `docs/releases.md`에 새 버전 항목을 씁니다. 릴리즈 설명과 앱의 릴리스 노트가 이 항목을 읽고, 항목이 없으면 워크플로가 실패합니다.
- 모든 `package.json`과 `package-lock.json`의 버전을 올립니다. `npm version`과 `scripts/sync-workspace-versions.mjs`는 쓰지 않습니다. Paseo의 `CHANGELOG.md`에서 새 버전을 찾다가 실패하고, `packages/desktop/package.json`의 저장소 주소를 Paseo 것으로 되돌립니다.
- `node scripts/check-release-version.mjs --source-tag v0.22.5`로 빠뜨린 곳이 없는지 확인합니다. 워크플로도 같은 검사를 합니다. 앱은 자기와 버전이 다른 데몬을 재시작하므로, 일부만 올리면 실행 중인 에이전트가 끊깁니다.

릴리즈 전 검사(`check-*` 작업)에 넣은 것과 뺀 것입니다.

| 검사                                                                        | 넣음   | 이유                                                                      |
| --------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------- |
| 버전, 타입 검사, 린트, 서식                                                 | 예     |                                                                           |
| 이 워크플로와 빌드가 쓰는 스크립트의 테스트                                 | 예     |                                                                           |
| `protocol`, `client`, `relay`, `highlight`, `plugin`, `desktop` 단위 테스트 | 예     |                                                                           |
| `server`의 D:GPT 연결, Git, 세션 테스트                                     | 예     |                                                                           |
| `app`의 D:GPT 화면, 데스크톱 설정, 번역 테스트                              | 예     |                                                                           |
| `scripts/ci-workflow.test.mjs`, `scripts/release-triggers.test.mjs`         | 아니오 | Paseo 워크플로의 자동 실행을 기대합니다. 우리가 껐으므로 7개가 실패합니다 |
| Nightly, npm, F-Droid, macOS 매니페스트 스크립트 테스트                     | 아니오 | 우리 릴리즈가 쓰지 않습니다                                               |
| `server`, `app`의 나머지 테스트, `cli`, E2E                                 | 아니오 | 다른 에이전트 CLI나 브라우저가 필요하고 오래 걸립니다                     |

## 할 일

1. ~~**브랜딩**~~: 끝났습니다(2026-12-22). macOS에서는 아직 확인하지 않았습니다.
2. ~~**D:GPT 기본 연결**~~: 끝났습니다(2026-12-23). `dgpt` 기본 프로바이더·터미널 프로필·아이콘 등록, 나머지 내장 프로바이더·비D:GPT 내장 플러그인 숨김, `opencode` 비활성 시 브리지 미기동까지 반영했습니다.
3. ~~**API 키 입력**~~: 끝났습니다(2026-12-23). 첫 실행 안내와 설정 화면에서 게이트웨이 검증 후 `~/.dgpt/agent/auth.json` 저장·삭제 및 모델 목록 자동 갱신이 동작합니다.
4. ~~**`dgpt` 동봉**~~: 끝났습니다(2026-12-23). `dgpt-cli` v2.0.0 검증·동봉·터미널 심·macOS 서명 권한·라이선스(`NOTICE`, `LICENSE-dgpt`, `LICENSE-dgpt-pi-MIT`)를 반영했습니다. Linux x64와 Windows x64 실기 실행 및 GitHub Actions(`ubuntu-22.04`, `windows-latest`) 스모크까지 확인했습니다. macOS 실제 공증/서명 실행은 아직 확인하지 않았습니다.
5. **CI**: 기존 Paseo 자동 트리거 워크플로를 모두 `workflow_dispatch` 전용으로 전환한 뒤 GitHub Actions를 켰고, D:GPT for Desktop 전용 Linux·Windows 릴리즈 워크플로(`.github/workflows/dgpt-desktop-release.yml`)로 `v0.22.3`을 배포했습니다(2026-12-23). PR 자동 검증 CI, Nightly 스크립트(`scripts/nightly-*.mjs`, `scripts/gpui.mjs`), `.github/ci-paths.yml`과 `scripts/ci-workflow.test.mjs`의 `skills/paseo-plugin` 경로 정리 작업이 남아 있습니다.
6. **배포 준비**: `v0.22.3` Linux·Windows 정식 릴리즈를 GitHub Releases에 공개했습니다(내장 플러그인 `requirements.paseo >= 0.17.6` 호환 유지). macOS 인증서·서명 빌드와 Nightly 채널 구성이 남아 있습니다.
