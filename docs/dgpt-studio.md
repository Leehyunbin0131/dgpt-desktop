# D:GPT Studio

[Paseo](https://github.com/getpaseo/paseo) 소스를 바탕으로 만드는 별도의 데스크톱 앱입니다. 에이전트는 D:GPT CLI(`dgpt`) 하나만 연결합니다. Paseo의 포크나 기여용 저장소가 아니며, Paseo와 대구대학교의 공식 제품도 아닙니다.

## 원칙

- **다른 프로바이더는 지우지 않고 숨깁니다.** 파일을 지우면 Paseo 새 버전을 병합할 때마다 충돌합니다.
- **우리 코드는 새 파일에 둡니다.** Paseo 파일에는 연결에 필요한 최소한만 고칩니다.
- **Paseo 이름과 로고는 제품에 쓰지 않습니다.** 출처를 밝히는 문장에만 씁니다.
- **화면에 보이지 않는 이름은 그대로 둡니다.** `@getpaseo/*`, `PASEO_*` 환경 변수, `paseo.json`, 컴포넌트 이름이 여기에 듭니다. 바꾸면 병합 충돌만 늘어납니다.

## 이름과 주소

값은 `packages/protocol/src/brand.ts`와 `packages/desktop/electron-builder.yml`에 있습니다. 데스크톱 스크립트가 쓰는 파일 이름은 `packages/desktop/scripts/package-names.js`에 있습니다. Paseo와 같은 컴퓨터에 설치해도 서로 겹치지 않게 골랐습니다.

| 항목                        | 값                                                      |
| --------------------------- | ------------------------------------------------------- |
| 제품 이름                   | `D:GPT Studio`                                          |
| 파일 이름(macOS, Windows)   | `DGPT Studio` (`:`는 파일 이름에 쓸 수 없음)            |
| 명령어, Linux 실행 파일     | `dgpt-studio`                                           |
| 앱 ID                       | `io.github.leehyunbin0131.dgpt-studio`                  |
| 데이터 폴더                 | `~/.dgpt-studio`                                        |
| 앱 설정 폴더(Linux)         | `~/.config/dgpt-studio`                                 |
| 데몬 포트                   | `4787` (Paseo는 `6767`)                                 |
| 링크                        | `dgpt-studio://`                                        |
| 업데이트, 릴리스 노트, 신고 | `Leehyunbin0131/dgpt-studio` (저장소가 공개되어야 동작) |
| 오케스트레이션 스킬         | `dgpt-studio`, `dgpt-studio-*`                          |

문구는 `scripts/brand/rebrand.mjs`가 한꺼번에 바꿉니다. 우리 문구에서 Paseo 자체를 가리킬 때는 `upstream Paseo`라고 씁니다. 그러면 스크립트가 건드리지 않습니다. 아이콘은 `scripts/brand/build-icons.mjs`가 D:GPT 로고로 모두 다시 그립니다.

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

아직 확인하지 않은 것: Windows, macOS, 창 닫기로 정상 종료, 턴별 변경 검토.

연결에 쓴 `config.json`입니다. `sessionDir`은 CLI 세션을 가져올 때만 쓰입니다.

```json
{
  "version": 1,
  "agents": {
    "providers": {
      "dgpt": {
        "extends": "pi",
        "label": "D:GPT",
        "command": ["dgpt"],
        "options": { "sessionDir": "~/.dgpt/agent/sessions" }
      },
      "claude": { "enabled": false },
      "codex": { "enabled": false },
      "copilot": { "enabled": false },
      "opencode": { "enabled": false },
      "pi": { "enabled": false },
      "antigravity": { "enabled": false },
      "mistral-vibe": { "enabled": false },
      "muse": { "enabled": false }
    }
  }
}
```

이 설정만으로는 모델 선택 창에서만 사라집니다. 첫 실행 안내의 제공자 목록과 터미널 프로필에는 계속 나옵니다.

`dgpt`의 설정 폴더와 세션 폴더는 환경 변수 `DGPT_CODING_AGENT_DIR`, `DGPT_CODING_AGENT_SESSION_DIR`로 바꿉니다. `PI_`로 시작하는 이름은 듣지 않습니다.

## 빌드

수정하지 않은 v0.22.3 소스가 이 저장소에서 빌드되고, 만든 앱에서 `dgpt` 답변까지 받는 것을 확인했습니다(2026-12-22, Linux x64, 설치 포함 6분 35초).

```bash
npm ci
npm run build:desktop -- --publish never --linux dir --x64
```

결과는 `packages/desktop/release/linux-unpacked`에 생깁니다. NixOS에서는 두 명령과 앱 실행 모두 FHS 환경 안에서 해야 합니다.

## 할 일

1. ~~**브랜딩**~~: 끝났습니다(2026-12-22). Windows와 macOS에서는 아직 확인하지 않았습니다.
2. **D:GPT 기본 연결**: `dgpt` 프로바이더를 기본값으로 넣고 나머지를 숨깁니다. 관련 파일은 `packages/protocol/src/provider-manifest.ts`, `packages/protocol/src/terminal-profiles.ts`, `packages/server/src/server/agent/provider-registry.ts`입니다. OpenCode를 끄면 사용자 OpenCode 설정 폴더에 `paseo-managed-bridge`가 설치되지 않는지도 확인합니다. 그 폴더는 Paseo와 함께 쓰는 자리입니다.
3. **API 키 입력**: 첫 실행 안내의 제공자 단계(`packages/app/src/onboarding/internal/steps/providers-step.tsx`)를 `sk-dgpt-...` 키 입력으로 바꿉니다.
4. **`dgpt` 동봉**: 플랫폼별 실행 파일을 설치 파일에 넣습니다(압축 46~59MB).
5. **CI**: 저장소의 GitHub Actions는 꺼 두었습니다. Paseo의 워크플로에는 `main` 푸시만으로 웹사이트 배포나 Docker 빌드가 시작되는 것이 있습니다. 필요한 것만 고친 뒤 켭니다. 워크플로와 배포 스크립트(`scripts/nightly-*.mjs`, `scripts/gpui.mjs`)에는 Paseo 이름과 저장소가 그대로 있습니다. `.github/ci-paths.yml`과 `scripts/ci-workflow.test.mjs`의 `skills/paseo-plugin` 경로도 `skills/dgpt-studio-plugin`으로 바꿉니다.
6. **배포 준비**: 저장소를 공개하고 버전 번호를 정합니다. 지금은 Paseo와 같은 0.22.3이고, 플러그인이 요구하는 `requirements.paseo`를 이 번호와 비교합니다. Nightly 채널은 CI가 만들어야 쓸 수 있습니다.
