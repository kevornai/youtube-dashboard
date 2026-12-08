# 드릴 목록 (앱의 드릴 DB 원본)

- 만든 날: 2026-12-07
- 이 파일이 앱 드릴 목록의 원본이다. 고친 뒤 `python3 tools/export_drills.py` 를 돌리면 `app/drill_data.json` 이 다시 만들어진다.
- **영어 이름은 출처에 적힌 그대로다.** 검색하면 같은 이름으로 나온다. 한국어 이름은 그 이름을 소리 나는 대로 옮기거나 풀어 쓴 것이고, 한국 수영장에서 실제로 부르는 이름과 다를 수 있다. 다르면 "한국어" 칸을 고치면 된다.
- "어떻게" 칸은 출처의 설명을 읽고 내가 다시 쓴 한두 문장이다. 출처의 문장·세트·그림은 옮기지 않았다.
- "판정" 칸: 비워 두면 앱에 나온다. "틀림"이라고 적으면 앱에서 빠진다.
- 단위: m = 거리로 센다, 회 = 횟수로 센다.
- 갈래: 자세(뜨기·몸 위치·회전) / 호흡 / 발차기 / 팔 / 박자

## 출처
- U-FR: USMS(미국 마스터즈 수영) 자유형 안내서 — https://www.usms.org/fitness-and-training/guides/freestyle (body-position, breathing, kick, pull)
- U-BK: USMS 배영 드릴 — https://www.usms.org/fitness-and-training/guides/backstroke/body-position/drills , …/kick/drills , …/pull/drills
- U-BR: USMS 평영 드릴 — https://www.usms.org/fitness-and-training/guides/breaststroke/body-position/drills , …/kick/drills , …/pull/drills , …/timing/drills
- U-FL: USMS 접영 드릴 — https://www.usms.org/fitness-and-training/guides/butterfly/body-position/drills , …/kick/drills , …/pull/drills , …/timing/drills
- YSL: YourSwimLog 자유형 드릴 — https://www.yourswimlog.com/freestyle-drills
- GM: 팀 드릴 모음(gomotionapp) — https://www.gomotionapp.com/team/scmvnm/page/training/stroke-drills
- AR: Arena 배영 드릴 10가지 — https://blog.arenaswim.com/en/training-technique/10-drills-all-budding-backstroke-swimmers-should-try/
- SE: Swim England 배영 기본과 드릴 — https://swimming.org/masters/backstroke-basics-and-drills
- SW: Swimming World 한 팔 접영 단계 — https://www.swimmingworldmagazine.com/news/finis-tip-of-the-week-single-arm-butterfly-progression
- SC: Swimming Canada 마스터즈 드릴 — https://www.swimming.ca/en/masters/fitness/drills/ (검색 결과 요약으로만 확인, 페이지는 열리지 않음)
- ED: 우리 근거 문서 evidence-drills.md (여러 단체가 같은 연습을 권한 것)

## 자유형

| 키 | 갈래 | 영어 | 한국어 | 단위 | 어떻게 | 도구 | 출처 | 판정 |
|---|---|---|---|---|---|---|---|---|
| fr-bobs | 호흡 | Bobs | 보빙 | 회 | 서서 물속으로 내려가며 숨을 내쉬고, 올라와서 들이마셔요. 물속에서 내쉬는 박자를 익혀요. | | U-FR | |
| fr-blowbobs | 호흡 | Blowout Bobs | 다 내쉬는 보빙 | 회 | 보빙과 같지만 머리가 물에 들어가자마자 숨을 한 번에 다 내쉬어요. | | U-FR | |
| fr-strokeroll | 호흡 | Stroke and Roll | 스트로크 앤 롤 | m | 자유형으로 가다가 숨 쉴 때 몸을 통째로 굴려 등으로 누워요. 머리를 들지 않고 몸을 돌려 숨 쉬는 느낌을 익혀요. | | U-FR | |
| fr-snorkel | 호흡 | Snorkel Swimming | 스노클 자유형 | m | 스노클을 물고 자유형을 해요. 숨 쉬는 동작을 빼고 자세에만 집중해요. | 스노클 | U-FR | |
| fr-cheat | 호흡 | Cheat Breathing | 숨 쉬는 시늉 | m | 숨을 마시지 않고 고개만 아주 작게 돌려요. 숨 쉴 때 머리가 덜 움직이게 해요. | | U-FR | |
| fr-bilateral | 호흡 | Bilateral Breathing | 양쪽 호흡 | m | 오른쪽과 왼쪽 양쪽으로 번갈아 숨을 쉬어요. | | U-FR | |
| fr-restrict | 호흡 | Restricted Breathing | 호흡 줄이기 | m | 평소보다 팔을 더 여러 번 저은 뒤에 숨을 쉬어요. 숨 오래 참기 연습은 아니에요. | | U-FR | |
| fr-ballfloat | 자세 | Ball Float | 공 뜨기 | 회 | 무릎을 안고 몸을 공처럼 말아 떠요. 폐의 공기가 몸을 띄우는 느낌을 익혀요. | | U-FR | |
| fr-letter | 자세 | Letter Floats | 글자 뜨기 (X·I) | 회 | 엎드려 팔다리를 X자나 I자로 뻗고 떠요. 다리를 수면 가까이 두는 힘을 익혀요. | | U-FR | |
| fr-glide | 자세 | Streamline Glide | 스트림라인 글라이드 | 회 | 벽을 밀고 팔을 머리 위로 모은 채 미끄러져요. | | ED | |
| fr-elevator | 자세 | Elevator Swim | 엘리베이터 스윔 | m | 머리를 높이 든 자세에서 조금씩 낮춰 가며 헤엄쳐요. 다리가 뜨는 머리 높이를 찾아요. | | U-FR | |
| fr-uwrecov | 자세 | Underwater Recovery | 물속 되돌리기 | m | 팔을 물 밖으로 넘기지 않고 물속으로 앞으로 되돌려요. 어깨를 돌리는 때를 익혀요. | | U-FR | |
| fr-overunder | 자세 | Over-Under Freestyle | 오버 언더 자유형 | m | 한 팔은 물 위로, 다른 팔은 물속으로 되돌려요. 물속 되돌리기에서 보통 자유형으로 넘어가는 단계예요. | | U-FR | |
| fr-straightarm | 자세 | Straight-Arm, Breath-Every-Stroke Freestyle | 팔 펴고 매번 숨 쉬기 | m | 팔을 곧게 펴서 넘기고 팔을 저을 때마다 숨을 쉬어요. 몸을 크게 굴리는 연습이에요. | | U-FR | |
| fr-sidekick | 발차기 | Kicking on Your Side | 사이드킥 | m | 옆으로 누워 아래쪽 팔을 앞으로 뻗고 발차기를 해요. | 오리발(선택) | U-FR ED | |
| fr-6kick | 발차기 | 6-Kick Switch | 6킥 스위치 | m | 옆으로 누워 6번 차고, 팔을 한 번 저어 반대쪽으로 넘어가요. 균형과 몸 굴리기를 익혀요. | 오리발(선택) | YSL GM ED | |
| fr-backkick | 발차기 | Streamline Kicking on Your Back | 누워서 스트림라인 킥 | m | 등을 대고 누워 팔을 머리 위로 모으고 발차기를 해요. 무릎이 물 밖으로 나오지 않게 해요. | | U-FR | |
| fr-vertkick | 발차기 | Vertical Kick | 버티컬 킥 (서서 차기) | 회 | 깊은 물에서 몸을 세우고 발차기로 떠 있어요. 무릎이 아니라 엉덩이에서 차게 돼요. | | U-FR | |
| fr-wallkick | 발차기 | Wall Kick | 벽 잡고 킥 | 회 | 벽을 잡고 엎드려 발차기를 해요. 발에 물이 걸리는 느낌을 찾아요. | | U-FR ED | |
| fr-snorkick | 발차기 | Snorkel Kicking | 스노클 킥 | m | 스노클을 물고 얼굴을 넣은 채 발차기를 해요. 머리를 들지 않은 자세로 차는 연습이에요. | 스노클 | U-FR | |
| fr-surfkick | 발차기 | Surf Kicking | 서프 킥 | m | 킥판 없이 팔을 앞으로 뻗고 머리를 든 채 발차기를 해요. 엉덩이가 가라앉지 않게 차는 연습이에요. | | U-FR | |
| fr-tombstone | 발차기 | Tombstone Drill | 톰스톤 킥 | m | 킥판을 세워 물을 막으면서 발차기를 해요. 저항을 이기는 힘을 길러요. | 킥판 | U-FR | |
| fr-kickcount | 발차기 | Stroke-Count Kicking | 팔 수 줄여 차기 | m | 평소보다 팔 젓는 횟수를 4~6번 줄이고 모자란 만큼 발차기로 가요. | | U-FR | |
| fr-catchup | 팔 | Catch-Up | 캐치업 | m | 한 팔을 앞에 뻗어 두고, 다른 팔이 돌아와 손이 닿으면 팔을 바꿔요. | | YSL GM ED | |
| fr-powercu | 팔 | Power Catch-Up | 파워 캐치업 | m | 캐치업처럼 한 팔씩 젓되, 팔 전체로 물을 곧게 뒤로 밀어요. | | U-FR | |
| fr-fingertip | 팔 | Fingertip Drag | 핑거팁 드래그 | m | 팔을 앞으로 넘길 때 손끝으로 수면을 끌어요. 팔꿈치가 손보다 높게 넘어가요. | | YSL GM | |
| fr-zipper | 팔 | Zipper | 지퍼 드릴 | m | 손이 물에서 나올 때 엄지로 옆구리를 타고 겨드랑이까지 올려요. | | GM | |
| fr-onearm | 팔 | Single-Arm Freestyle | 한 팔 자유형 | m | 한 팔로만 자유형을 해요. 다른 팔은 앞에 뻗거나 옆에 붙여요. | 오리발(선택) | YSL ED | |
| fr-fist | 팔 | Closed Fist | 주먹 쥐고 자유형 | m | 주먹을 쥐고 자유형을 해요. 손 대신 팔뚝으로 물을 미는 느낌을 익혀요. | | U-FR YSL | |
| fr-scull | 팔 | Sculling | 스컬링 | m | 팔을 앞에 두고 손을 좌우로 저어 앞으로 가요. 손에 물이 걸리는 느낌을 익혀요. | 스노클·풀부이(선택) | YSL ED | |
| fr-dogpaddle | 팔 | Human Paddle | 도그 패들 (개헤엄) | m | 팔을 물속으로 되돌리면서 한 팔씩 물을 곧게 뒤로 당겨요. | | U-FR | |
| fr-wallpull | 팔 | Wall Pull | 벽에서 당기기 | 회 | 벽 앞에 서서 손과 팔뚝 전체로 물을 뒤로 미는 동작을 익혀요. | | U-FR | |
| fr-strokecnt | 팔 | Stroke-Count Swimming | 스트로크 수 세기 | m | 25m를 가는 동안 팔을 몇 번 젓는지 세요. 적을수록 한 번에 멀리 간 거예요. | | U-FR ED | |

## 배영

| 키 | 갈래 | 영어 | 한국어 | 단위 | 어떻게 | 도구 | 출처 | 판정 |
|---|---|---|---|---|---|---|---|---|
| bk-xfloat | 자세 | X Float | 누워서 X자 뜨기 | 회 | 등을 대고 누워 팔다리를 X자로 벌리고 떠요. | | U-BK | |
| bk-ifloat | 자세 | I Float | 누워서 I자 뜨기 | 회 | 등을 대고 누워 팔을 머리 위로 뻗어 I자로 떠요. | | U-BK | |
| bk-cup | 자세 | Cup on Forehead | 이마에 컵 올리기 | m | 물을 담은 컵을 이마에 올리고 떨어뜨리지 않게 배영을 해요. 머리를 가만히 두는 연습이에요. | 플라스틱 컵 | AR SE | |
| bk-headup | 자세 | Head-Up Backstroke | 헤드업 배영 | m | 머리를 든 채 배영을 해요. 팔을 넘기는 것과 어깨가 도는 것이 이어진다는 걸 느껴요. | | U-BK | |
| bk-boatkick | 발차기 | Boat Kick | 보트 킥 | m | 등을 대고 누워 손을 엉덩이 옆에 두고 발차기를 해요. | | U-BK | |
| bk-boardkick | 발차기 | Kicking on Your Back with Kickboard | 킥판 안고 배영 킥 | m | 킥판을 무릎 위쪽에 두고 누워서 발차기를 해요. 무릎이 킥판에 닿으면 무릎을 굽히고 있는 거예요. | 킥판 | U-BK | |
| bk-streamkick | 발차기 | Kicking in Streamlined Position | 스트림라인 배영 킥 | m | 누워서 팔을 머리 위로 모으고 발차기를 해요. | | U-BK | |
| bk-balkick | 발차기 | Kicking in Balanced Position | 옆으로 누워 배영 킥 | m | 한쪽으로 몸을 돌려 아래쪽 팔은 머리 위로, 위쪽 팔은 몸 옆에 두고 발차기를 해요. | | U-BK | |
| bk-6kick | 발차기 | 6-Kick Switch (Backstroke) | 배영 6킥 스위치 | m | 한 팔은 위로, 한 팔은 옆에 두고 6번 찬 뒤 팔을 한 번 저어 반대쪽으로 넘어가요. | 오리발(선택) | AR SE | |
| bk-vertkick | 발차기 | Vertical Kick | 버티컬 킥 (서서 차기) | 회 | 깊은 물에서 몸을 세우고 발차기로 떠 있어요. | | U-BK | |
| bk-onearm | 팔 | Single-Arm Backstroke | 한 팔 배영 | m | 한 팔은 옆에 붙이고 다른 팔로만 배영을 해요. | | U-BK AR | |
| bk-double | 팔 | Double-Arm Backstroke | 양팔 배영 | m | 두 팔을 동시에 저어요. 몸이 덜 돌아가서 물을 곧게 뒤로 미는 연습이 돼요. | | U-BK AR | |
| bk-ssd | 팔 | Single-Single-Double | 한 팔·한 팔·양팔 | m | 왼팔 한 번, 오른팔 한 번, 양팔 한 번을 이어서 해요. | | U-BK | |
| bk-delay | 박자 | Delay Backstroke | 딜레이 배영 | m | 한 팔을 다 당긴 뒤에 몸을 반대쪽으로 돌리고, 그다음 팔을 넘겨요. 몸 돌리는 때를 늦추는 연습이에요. | | U-BK | |
| bk-uwrecov | 박자 | Underwater-Recovery Backstroke | 물속 되돌리기 배영 | m | 당긴 팔을 물속으로 되돌리면서 배영을 해요. 몸 돌리는 때를 익혀요. | | U-BK | |
| bk-sidepull | 팔 | Side Pull | 옆으로 누워 당기기 | m | 완전히 옆으로 누운 채 몸을 돌리지 않고 팔을 당겨요. | | U-BK | |
| bk-fist | 팔 | Closed Fist | 주먹 쥐고 배영 | m | 주먹을 쥐고 배영을 해요. 팔뚝으로 물을 미는 느낌을 익혀요. | | U-BK | |
| bk-strokecnt | 팔 | Stroke-Count Swimming | 스트로크 수 세기 | m | 25m를 가는 동안 팔을 몇 번 젓는지 세요. | | U-BK | |

## 평영

| 키 | 갈래 | 영어 | 한국어 | 단위 | 어떻게 | 도구 | 출처 | 판정 |
|---|---|---|---|---|---|---|---|---|
| br-backkick | 발차기 | Kicking on Your Back | 누워서 평영 킥 | m | 등을 대고 누워 평영 발차기를 해요. 무릎을 앞으로 당기지 말고 뒤꿈치를 엉덩이로 가져와요. | | U-BR ED | |
| br-kneeboard | 발차기 | Kick on Your Back With a Board on Your Knees | 무릎에 킥판 대고 평영 킥 | m | 누워서 킥판을 무릎 위에 대고 평영 발차기를 해요. 무릎이 킥판을 치면 무릎을 당기고 있는 거예요. | 킥판 | U-BR | |
| br-boardkick | 발차기 | Kicking With a Board | 킥판 평영 킥 | m | 킥판을 잡고 평영 발차기만 해요. | 킥판 | U-BR ED | |
| br-wallkick | 발차기 | Wall Kick | 벽 잡고 평영 킥 | 회 | 벽을 잡고 평영 발차기를 해요. 발바닥으로 물을 미는 느낌을 찾아요. | | U-BR | |
| br-vertkick | 발차기 | Vertical Kick | 버티컬 평영 킥 | 회 | 깊은 물에서 몸을 세우고 평영 발차기로 떠 있어요. 물을 아래로 곧게 밀게 돼요. | | U-BR | |
| br-buoykick | 발차기 | Kick With Pull Buoy Between Legs | 풀부이 끼고 평영 킥 | m | 무릎 사이에 풀부이를 끼고 평영 발차기를 해요. 무릎이 벌어지지 않고 발만 바깥으로 돌아가요. | 풀부이 | U-BR ED | |
| br-2k1p | 박자 | Two-Kick, One-Pull | 2킥 1풀 | m | 발차기를 두 번 하고 팔을 한 번 저어요. | | U-BR ED | |
| br-3k1p | 박자 | Three-Kick, One-Pull | 3킥 1풀 | m | 발차기를 세 번 하고 팔을 한 번 저어요. | | U-BR | |
| br-2p1k | 박자 | Two-Pull, One-Kick | 2풀 1킥 | m | 팔을 두 번 젓고 발차기를 한 번 해요. | | U-BR | |
| br-3p1k | 박자 | Three-Pull, One-Kick | 3풀 1킥 | m | 팔을 세 번 젓고 발차기를 한 번 해요. | | U-BR | |
| br-delay | 박자 | Delay Breaststroke | 딜레이 평영 | m | 팔을 다 젓고 몸을 곧게 편 다음에 발차기를 해요. 팔과 다리를 따로 떼는 연습이에요. | | U-BR | |
| br-dolphin | 팔 | Breaststroke With Dolphin Kick | 평영 팔 + 돌핀킥 | m | 평영 팔에 돌핀킥을 한 번씩 붙여요. 발차기 걱정 없이 팔에 집중해요. | | U-BR | |
| br-flutter | 팔 | Breaststroke With Flutter Kick | 평영 팔 + 자유형 킥 | m | 평영 팔에 자유형 발차기를 붙여요. 몸이 위아래로 덜 출렁여요. | | U-BR | |
| br-scull | 팔 | Sculling | 스컬링 | m | 팔을 앞에 두고 손을 좌우로 저어요. 평영 팔의 옆으로 젓는 움직임을 익혀요. | | U-BR | |
| br-headup | 자세 | Head-Up Breaststroke | 헤드업 평영 | m | 머리를 든 채 평영을 해요. 머리가 높으면 몸이 어떻게 가라앉는지 느껴요. | | U-BR | |
| br-underwater | 박자 | Underwater Breaststroke | 물속 평영 | m | 물속에서 평영을 해요. 팔과 다리의 박자가 자연스럽게 맞아요. 숨을 오래 참지 않아요. | | U-BR | |
| br-fist | 팔 | Closed Fist | 주먹 쥐고 평영 | m | 주먹을 쥐고 평영을 해요. | | U-BR | |
| br-strokecnt | 팔 | Stroke-Count Swimming | 스트로크 수 세기 | m | 25m를 가는 동안 팔을 몇 번 젓는지 세요. | | U-BR | |

## 접영

| 키 | 갈래 | 영어 | 한국어 | 단위 | 어떻게 | 도구 | 출처 | 판정 |
|---|---|---|---|---|---|---|---|---|
| fl-bodydolphin | 자세 | Body Dolphin | 바디 돌핀 | m | 팔을 몸 옆에 붙이고 몸통으로 웨이브를 타요. | | SC | |
| fl-boardkick | 발차기 | Butterfly Kick with a Kickboard | 킥판 돌핀킥 | m | 킥판을 잡고 돌핀킥만 해요. | 킥판 | U-FL | |
| fl-backkick | 발차기 | Streamlined Butterfly Kick on Your Back | 누워서 돌핀킥 | m | 등을 대고 누워 팔을 머리 위로 모으고 돌핀킥을 해요. 위아래 양쪽으로 차게 돼요. | | U-FL | |
| fl-vertkick | 발차기 | Vertical Butterfly Kick | 버티컬 돌핀킥 | 회 | 깊은 물에서 몸을 세우고 돌핀킥으로 떠 있어요. | | U-FL | |
| fl-surfkick | 발차기 | Surf Kick | 서프 킥 | m | 팔을 앞으로 뻗고 머리를 든 채 돌핀킥을 해요. 숨 쉴 때 엉덩이가 가라앉지 않게 하는 연습이에요. | | U-FL | |
| fl-wallkick | 발차기 | Wall Kick | 벽 잡고 돌핀킥 | 회 | 벽을 잡고 엎드려 돌핀킥을 해요. | | U-FL | |
| fl-4k1p | 박자 | 4-Kick, 1-Pull | 4킥 1풀 | m | 돌핀킥을 네 번 하고 팔을 한 번 저어요. | | U-FL | |
| fl-onearm | 박자 | One-Arm Butterfly With Nonstroking Arm Extended | 한 팔 접영 (반대 팔 앞으로) | m | 한 팔은 앞에 뻗어 두고 다른 팔로만 접영을 해요. 출렁임이 작아져요. | 오리발(선택) | U-FL SW ED | |
| fl-onearmdn | 박자 | One-Arm Butterfly With Nonstroking Arm Down | 한 팔 접영 (반대 팔 옆에) | m | 한 팔은 몸 옆에 붙이고 다른 팔로만 접영을 해요. 출렁임이 커져요. | 오리발(선택) | U-FL | |
| fl-333 | 박자 | 3-3-3 | 3-3-3 드릴 | m | 오른팔 3번, 왼팔 3번, 양팔 3번을 이어서 해요. | 오리발(선택) | SW | |
| fl-flutter | 자세 | Butterfly With Flutter Kick | 접영 팔 + 자유형 킥 | m | 접영 팔에 자유형 발차기를 붙여요. 몸을 납작하게 유지하는 연습이에요. | | U-FL | |
| fl-headup | 자세 | Head-up Butterfly | 헤드업 접영 | m | 머리를 든 채 접영을 해요. 몸 위치를 지키기 어렵게 만들어 연습해요. | | U-FL | |
| fl-skate | 박자 | Skate Drill | 스케이트 드릴 | m | 접영에서 숨 쉬는 때와 몸 위치를 익히는 드릴이에요. (설명 앞부분만 읽음, 방법은 확인 필요) | | U-FL | |
| fl-fins | 박자 | Butterfly With Fins | 오리발 접영 | m | 오리발을 끼고 접영을 해요. 다리가 언제 무엇을 하는지 알기 쉬워요. | 오리발 | U-FL ED | |
| fl-fist | 팔 | Closed Fist | 주먹 쥐고 접영 | m | 주먹을 쥐고 접영을 해요. | | U-FL | |
| fl-strokecnt | 팔 | Stroke-Count Swimming | 스트로크 수 세기 | m | 25m를 가는 동안 팔을 몇 번 젓는지 세요. | | U-FL | |
