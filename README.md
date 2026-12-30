# 한푼

한 푼까지 맞는 무료 가계부. 자취생을 위해 만들었어요.

- 수식 없이 금액만 적으면 한 달 용돈과 남은 돈이 계산돼요.
- 회원가입, 광고, 구독이 없어요.
- 적은 내용은 서버로 보내지 않고 쓰는 사람의 브라우저에만 저장돼요. 폰을 바꿀 때는 앱 안의 백업 파일을 쓰면 돼요.
- 외부에서 불러오는 코드가 없고, 다른 사이트로의 연결은 페이지의 보안 설정(CSP)으로 막아 두었어요.
- 은행 앱 스크린샷에서 금액, 쓴 곳, 날짜를 읽어 올 수 있어요. 읽기는 기기 안에서만 하고 사진은 저장하거나 보내지 않아요.

스크린샷 읽기에는 [Tesseract.js](https://github.com/naptha/tesseract.js)와 [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast)를 써요 (Apache License 2.0, `ocr/LICENSE`).