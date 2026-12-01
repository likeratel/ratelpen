import type { MessageKey } from "./en";

export const ko: Record<MessageKey, string> = {
  "app.name": "ratelpen",
  "common.withShortcut": "{label} ({shortcut})",
  "common.errorWithDetail": "{summary} {detail}",

  "tool.pen": "펜",
  "tool.highlighter": "형광펜",
  "tool.line": "직선",
  "tool.arrow": "화살표",
  "tool.rect": "사각형",
  "tool.ellipse": "타원",
  "tool.text": "텍스트",
  "tool.eraser": "지우개",
  "tool.scissors": "가위",
  "toolHint.eraser": "지나간 부분의 잉크만 지웁니다",
  "toolHint.scissors": "닿은 획·도형·글자를 통째로 지웁니다",

  "board.none": "끔",
  "board.white": "흰색",
  "board.black": "검은색",

  "toolbar.label": "그리기 도구",
  "toolbar.move": "도구 막대 이동",
  "toolbar.color": "색 {index}",
  "toolbar.moreColors": "다른 색",
  "color.picker": "색 선택",
  "color.wheel": "색상환: 끌어서 색조와 채도 선택",
  "color.brightness": "밝기",
  "color.code": "색 코드(16진수 또는 RGB)",
  "color.favorite": "자주 쓰는 색에 추가",
  "color.unfavorite": "자주 쓰는 색에서 빼기",
  "color.favorites": "자주 쓰는 색",
  "color.noFavorites": "아직 없습니다. 별을 눌러 색을 저장하세요.",
  "color.useFavorite": "{color} 사용",
  "toolbar.thinner": "가늘게",
  "toolbar.thicker": "굵게",
  "toolbar.width": "굵기 {width}",
  "toolbar.fade": "사라지는 잉크",
  "toolbar.spotlight": "스포트라이트",
  "toolbar.board": "보드: {board}",
  "toolbar.undo": "실행 취소",
  "toolbar.redo": "다시 실행",
  "toolbar.clear": "이 화면 지우기",
  "toolbar.captureFile": "스크린숏 저장",
  "toolbar.captureClipboard": "스크린숏 복사",
  "toolbar.settings": "설정",
  "toolbar.exit": "그리기 모드 끝내기",

  "text.label": "텍스트",
  "text.placeholder": "입력 후 Enter",

  "toast.saved": "사진 폴더의 ratelpen에 {path} 저장함",
  "toast.savedNoPath": "스크린숏을 저장함",
  "toast.lockPermission":
    "그리는 동안 앱 전환을 막으려면 시스템 설정 › 개인정보 보호 및 보안 › 손쉬운 사용에서 ratelpen을 허용한 뒤 그리기 모드를 다시 켜세요.",
  "toast.lockFailed":
    "키보드를 잠그지 못했습니다. 다른 앱의 단축키가 그대로 동작합니다.",
  "toast.copied": "클립보드에 복사됨",
  "error.capturePermission":
    "화면 기록 권한이 없습니다. 시스템 설정의 화면 기록에서 ratelpen을 허용한 뒤 다시 시도하세요.",
  "error.captureFailed": "화면을 캡처하지 못했습니다.",
  "error.session": "설정을 바꾸지 못했습니다.",
  "error.report": "오버레이 상태를 알리지 못했습니다.",
  "error.action": "요청을 처리하지 못했습니다.",
  "error.bootstrap": "ratelpen을 시작하지 못했습니다.",

  "settings.title": "ratelpen 설정",
  "settings.loading": "설정을 불러오는 중…",
  "settings.loadFailed": "설정을 불러오지 못했습니다.",
  "settings.save": "저장",
  "settings.saving": "저장 중…",
  "settings.saved": "설정을 저장했습니다.",
  "settings.saveFailed": "설정을 저장하지 못했습니다.",
  "settings.unsaved": "저장하지 않은 변경 사항",
  "settings.invalid": "표시된 항목을 고친 뒤 저장하세요.",

  "settings.shortcuts": "전역 단축키",
  "settings.shortcutsHint":
    "입력 칸을 누른 뒤 키 조합을 누르세요. Command, Control, Option/Alt 중 하나가 포함되어야 합니다.",
  "settings.shortcut.toggleDraw": "그리기 모드 켜고 끄기",
  "settings.shortcut.clearAll": "모든 화면 지우기",
  "settings.shortcut.toggleSpotlight": "스포트라이트 켜고 끄기",
  "settings.shortcut.disabled": "사용 안 함",
  "settings.shortcut.recording": "키를 누르세요…",
  "settings.shortcut.clear": "{name} 사용 안 함",
  "settings.shortcut.unavailable":
    "이 단축키는 동작하지 않습니다. 다른 앱이 쓰고 있습니다. 다른 조합으로 바꿔 저장하세요.",
  "settings.shortcut.needsModifier":
    "Command, Control, Option/Alt 중 하나를 함께 누르세요.",
  "settings.shortcut.unsupported": "이 키는 단축키에 쓸 수 없습니다.",
  "settings.shortcut.duplicate": "단축키는 서로 달라야 합니다.",

  "settings.ink": "잉크",
  "settings.palette": "팔레트",
  "settings.paletteColor": "팔레트 색 {index}",
  "settings.defaultColor": "기본 색",
  "settings.defaultWidth": "기본 굵기(px)",

  "settings.fade": "사라지는 잉크",
  "settings.fadeSeconds": "사라지기까지(초)",
  "settings.fadeByDefault": "그리기 모드를 시작할 때 사라지는 잉크 켜기",

  "settings.spotlight": "스포트라이트",
  "settings.spotlightStyle": "모양",
  "settings.spotlight.halo": "커서 주위 원",
  "settings.spotlight.focus": "커서 주변만 남기고 어둡게",
  "settings.spotlightRadius": "반경(px)",

  "settings.general": "일반",
  "settings.clearOnExit": "그리기 모드를 끝낼 때 그림 지우기",
  "settings.lockWhileDrawing":
    "그리는 동안 키보드 잠금: 앱 전환, Mission Control, 다른 단축키 막기 (macOS, 손쉬운 사용 권한 필요)",
  "settings.launchAtLogin": "로그인할 때 ratelpen 열기",

  "settings.keys": "그리기 키",
  "settings.keysHint":
    "그리기 모드에서 쓰는 키입니다. 입력 칸을 누른 뒤 키를 누르세요. 보조 키와 함께 눌러도 됩니다. 동작마다 키를 두 개까지 둘 수 있습니다.",
  "settings.keys.fixed": "바꿀 수 없는 키",
  "settings.keys.action": "동작",
  "settings.keys.key": "키",
  "settings.keys.colors": "팔레트 색",
  "settings.keys.fade": "사라지는 잉크",
  "settings.keys.spotlight": "스포트라이트",
  "settings.keys.board": "보드 바꾸기(끔, 흰색, 검은색)",
  "settings.keys.undo": "실행 취소",
  "settings.keys.redo": "다시 실행",
  "settings.keys.select": "선택, 드래그하면 이동(Shift는 추가)",
  "settings.keys.clear": "선택한 것 지우기. 선택이 없으면 이 화면 지우기",
  "settings.keys.exit": "그리기 모드 끝내기",
  "settings.keys.constrain": "45° 직선, 정사각형, 원(드래그 중)",

  "settings.drawKeys.slot": "{action} 키 {index}",
  "settings.drawKeys.none": "없음",
  "settings.drawKeys.remove": "{name} 지우기",
  "settings.drawKeys.reset": "그리기 키를 기본값으로 되돌리기",
  "settings.drawKeys.reservedKey":
    "바꿀 수 없는 키입니다. Esc, Space, 1–8, 실행 취소/다시 실행은 다른 동작에 쓸 수 없습니다.",
  "settings.drawKeys.reserved":
    "Esc, Space, 1–8, 실행 취소/다시 실행은 그리기 키로 쓸 수 없습니다.",
  "settings.drawKeys.duplicate": "그리기 키는 한 번씩만 쓸 수 있습니다.",
  "settings.drawKeys.global":
    "전역 단축키와 같은 그리기 키가 있습니다. 다른 키를 고르세요.",
  "settings.drawKeys.invalid": "올바르지 않은 그리기 키가 있습니다.",

  "validation.range": "{min}~{max} 사이의 정수를 입력하세요.",
  "validation.color": "#ff3b30 같은 색 값을 쓰세요.",
};
