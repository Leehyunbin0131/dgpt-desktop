<p align="center">
  <img src="docs/images/dgpt-studio-icon.png" width="80" height="80" alt="D:GPT Studio 아이콘">
</p>

<h1 align="center">D:GPT Studio</h1>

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
  <a href="docs/dgpt-studio.md">개발 문서</a>
</p>

<p align="center">
  <img src="docs/images/dgpt-agent.gif" width="100%" alt="강의 검색 코드를 보며 DATA로 검색하면 어떤 강의가 나오는지 묻고 D:GPT의 답변을 확인하는 모습">
  <br>
  <sub>Linux 데스크톱 앱의 라이트 모드에서 녹화했습니다. 일부 장면은 빠르게 재생됩니다. · <a href="docs/images/dgpt-studio-workspace.png">정지 화면 보기</a></sub>
</p>

D:GPT Studio는 [D:GPT CLI](https://github.com/Leehyunbin0131/dgpt-cli)를 데스크톱에서 쓰기 위한 비공식 오픈 소스 앱입니다. 터미널에서 시작한 대화를 불러와 이어가고, 에이전트가 수정한 파일을 답변 옆에서 확인할 수 있습니다.

## 주요 기능

### 답변과 변경 코드 나란히 보기

Diff 탭을 대화 옆으로 끌어 놓으면 D:GPT의 답변을 읽으면서 수정된 코드를 확인할 수 있습니다. 아래에서는 `DATA`와 `data`의 검색 결과가 같은지 비교하는 테스트를 검토합니다.

![대화 옆에 Diff 탭을 열고 강의 검색 테스트의 변경 내용을 확인하는 모습](docs/images/dgpt-workspace.gif)

### 프로젝트를 오가며 작업하기

사이드바에서 강의 검색 프로젝트와 알고리즘 복습 노트를 오갑니다. 프로젝트로 돌아오면 이전 대화가 그대로 열립니다.

![강의 검색 코드에 관한 대화와 알고리즘별 시간 복잡도 정리 표를 번갈아 보는 모습](docs/images/dgpt-projects.gif)

### 내장 터미널에서 결과 확인하기

대화 옆에 터미널을 열고 `git diff --stat`으로 변경된 파일을 확인한 뒤 `npm test`로 테스트를 다시 실행합니다.

![내장 터미널에서 변경 내역을 확인하고 강의 검색 테스트를 실행하는 모습](docs/images/dgpt-terminal.gif)

## 시작하기

아직 설치 파일은 배포하지 않습니다. Linux x64에서는 소스에서 직접 빌드할 수 있습니다.

1. Node.js 22.16.0 이상과 [D:GPT CLI](https://github.com/Leehyunbin0131/dgpt-cli)를 설치하고 CLI에 API 키를 설정합니다.
2. 저장소를 내려받고 데스크톱 앱을 빌드합니다.

   ```bash
   git clone https://github.com/Leehyunbin0131/dgpt-studio.git
   cd dgpt-studio
   npm ci
   npm run build:desktop -- --publish never --linux dir --x64
   ```

3. [연결 설정 예시](docs/dgpt-studio.md#확인된-사실-2026-12-22)를 참고해 `~/.dgpt-studio/config.json`에 `dgpt`를 등록합니다.
4. `packages/desktop/release/linux-unpacked/`에서 `dgpt-studio`를 실행합니다.

> [!WARNING]
> 테스트한 `dgpt` 1.11.0은 별도 승인 없이 셸 명령을 실행합니다. 신뢰하는 프로젝트에서 사용하세요.

## 개발 현황

Linux x64에서 원본 앱과 `dgpt`를 연결해 세션 가져오기, 코드 수정, 터미널 실행을 확인했습니다. Windows와 macOS는 아직 검증하지 않았습니다.

- [x] D:GPT Studio 이름과 아이콘 적용
- [ ] D:GPT 기본 연결 및 첫 실행 시 API 키 입력
- [ ] 설치 파일에 D:GPT CLI 포함

[빌드 환경과 남은 작업](docs/dgpt-studio.md#빌드)을 확인하세요. 다른 언어의 README와 일부 개발 문서는 원본 프로젝트 기준입니다.

## 출처와 라이선스

[Paseo v0.22.3](https://github.com/getpaseo/paseo/tree/v0.22.3) 소스를 수정해 만들었습니다. 대구대학교나 Paseo의 공식 제품이 아닙니다.

[Apache License 2.0](LICENSE) · 원본 저작권 © Mohamed Boudra · [수정 내역 및 고지](NOTICE)
