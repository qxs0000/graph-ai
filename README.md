# Git for AI Conversations (1단계)

AI 대화를 트리 구조로 관리하는 웹 애플리케이션의 백엔드 1단계 구현입니다.

## 실행 방법

1. 패키지 설치
```
pip install -r requirements.txt
```

2. 서버 실행
```
uvicorn app.main:app --reload
```

## 주요 엔드포인트
- POST `/conversation`: 새 대화 트리 생성
- POST `/message`: 메시지 추가
- GET `/conversation/{tree_id}`: 트리 전체 조회
- GET `/history/{tree_id}/{node_id}`: 특정 노드까지의 히스토리 조회 


