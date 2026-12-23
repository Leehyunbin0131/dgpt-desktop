<p align="center">
  <img src="docs/images/dgpt-desktop-icon.png" width="80" height="80" alt="D:GPT for Desktop 아이콘">
</p>

<h1 align="center">D:GPT for Desktop</h1>

<p align="center">
  <strong>대구대학교 D:GPT로 코드를 고치고, 변경 사항을 검토하고, 테스트까지 한 창에서.</strong>
</p>

<p align="center">
  <a href="#개발-현황"><img src="https://img.shields.io/badge/status-in%20development-167E5C" alt="개발 중"></a>
  <a href="https://github.com/Leehyunbin0131/dgpt-cli"><img src="https://img.shields.io/badge/agent-D%3AGPT%20CLI-1E6AA6" alt="D:GPT CLI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-A86C0E" alt="Apache License 2.0"></a>
</p>

<p align="center">
  <a href="#주요-기능">주요 기능</a> ·
  <a href="#시작하기">시작하기</a> ·
  <a href="#개발-현황">개발 현황</a> ·
  <a href="docs/dgpt-desktop.md">개발 문서</a>
</p>

<p align="center">
  <a href="docs/images/dgpt-desktop-workspace.png">
    <img src="docs/images/dgpt-agent.gif" width="100%" alt="D:GPT에 검색된 강의 두 개의 코드와 이름을 표로 정리해 달라고 요청하는 대화">
  </a>
</p>

D:GPT for Desktop은 [D:GPT CLI](https://github.com/Leehyunbin0131/dgpt-cli)를 데스크톱에서 쓰기 위한 비공식 오픈 소스 앱입니다. 터미널에서 시작한 대화를 불러와 이어가고, 에이전트가 수정한 파일을 답변 옆에서 확인할 수 있습니다.

## 주요 기능

### 답변과 변경 코드 나란히 보기

Diff 탭을 대화 옆으로 끌어 놓고 D:GPT의 답변과 수정된 코드를 비교하세요.

![대화 옆에 Diff 탭을 열고 강의 검색 테스트의 변경 내용을 확인하는 모습](docs/images/dgpt-workspace.gif)

### 프로젝트를 오가며 작업하기

사이드바에서 프로젝트를 전환하고 이전 대화를 이어가세요.

![강의 검색 코드에 관한 대화와 알고리즘별 시간 복잡도 정리 표를 번갈아 보는 모습](docs/images/dgpt-projects.gif)

### 내장 터미널에서 결과 확인하기

대화 옆에 터미널을 열어 변경된 파일을 확인하고 테스트를 실행하세요.

![내장 터미널에서 변경 내역을 확인하고 강의 검색 테스트를 실행하는 모습](docs/images/dgpt-terminal.gif)

## 시작하기

[GitHub Releases](https://github.com/Leehyunbin0131/dgpt-desktop/releases/latest)에서 플랫폼에 맞는 설치 파일을 내려받아 실행할 수 있습니다. [D:GPT CLI](https://github.com/Leehyunbin0131/dgpt-cli)(`v2.0.0`)가 함께 동봉되어 있어 별도로 설치하지 않아도 됩니다.

- **Windows**: `DGPT-for-Desktop-Setup-*-x64.exe` (일반 PC) 또는 `DGPT-for-Desktop-Setup-*-arm64.exe` (ARM PC), 포터블 `.zip`
- **Linux (x64)**: `DGPT-for-Desktop-x86_64.AppImage`, `.deb`, `.rpm`, `.tar.gz`

1. 설치 후 `D:GPT for Desktop`을 실행합니다.
2. 첫 실행 안내 화면에서 D:GPT API 키(`sk-dgpt-...`)를 입력하면 검증 후 바로 사용할 수 있습니다. 키는 설정의 D:GPT 화면에서 언제든 바꿀 수 있습니다.

> [!NOTE]
> Windows 설치 파일은 코드 서명이 되어 있지 않아 최초 실행 시 SmartScreen 경고가 표시될 수 있습니다. **추가 정보** → **실행**으로 설치할 수 있습니다.

### 소스에서 직접 빌드하기

Node.js 22.16.0 이상이 설치되어 있으면 직접 빌드할 수 있습니다. 패키징 단계에서 `dgpt-cli` `v2.0.0`을 자동으로 검증해 동봉합니다.

```bash
git clone https://github.com/Leehyunbin0131/dgpt-desktop.git
cd dgpt-desktop
npm ci
# Linux x64
npm run build:desktop -- --publish never --linux dir --x64
# Windows x64
npm run build:desktop -- --publish never --win --x64
```

> [!WARNING]
> `dgpt`는 별도 승인 없이 셸 명령을 실행합니다. 신뢰하는 프로젝트에서 사용하세요.

## 개발 현황

Linux x64와 Windows(x64·arm64)에서 패키징과 스모크 테스트를 거친 설치 파일을 [릴리즈](https://github.com/Leehyunbin0131/dgpt-desktop/releases/latest)로 배포합니다. macOS 빌드와 공증은 아직 검증하지 않았습니다.

- [x] D:GPT for Desktop 이름과 아이콘 적용
- [x] D:GPT 기본 연결 및 첫 실행 시 API 키 입력
- [x] 설치 파일에 D:GPT CLI 포함
- [x] Linux·Windows 설치 파일 배포 ([최신 릴리즈](https://github.com/Leehyunbin0131/dgpt-desktop/releases/latest))
- [ ] macOS 빌드·서명 및 자동 테스트 CI·Nightly 채널 구성

[빌드 환경과 남은 작업](docs/dgpt-desktop.md#빌드)을 확인하세요. 다른 언어의 README와 일부 개발 문서는 원본 프로젝트 기준입니다.

## 출처와 라이선스

[Paseo v0.22.3](https://github.com/getpaseo/paseo/tree/v0.22.3) 소스를 수정해 만들었습니다. 대구대학교나 Paseo의 공식 제품이 아닙니다.

[Apache License 2.0](LICENSE) · 원본 저작권 © Mohamed Boudra · [수정 내역 및 고지](NOTICE)
