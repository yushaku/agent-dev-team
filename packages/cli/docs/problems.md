# Vấn đề thật và quyết định

Nguồn: retro và handoff của các Run thật (`jizen/.team/{derived-phase-status,mcp-batch-reads,meeting-bot,project-membership-qa}`, handoff của andpad_ocr, bisou) và lịch sử git của CLI cũ (20 commit, 10 là `fix`).

## Vì sao CLI cũ làm team lỗi nhiều hơn

```mermaid
flowchart LR
    A["Orchestrator gọi team gate open gate1"] --> B{"team kiểm tra luật cứng<br/>'phải có Task trước'"}
    B -- "refuse" --> C["Orchestrator đi vòng:<br/>gọi orca trực tiếp / sửa tay"]
    C --> D["Orca biết có gate<br/>run.json KHÔNG biết"]
    D --> E["State lệch"]
    E --> F["Lệnh sau: submit / accept<br/>đọc run.json sai → refuse tiếp"]
    F --> C
    B -- "ok" --> G["Ghi run.json + ghi Orca<br/>(2 nơi, phải đồng bộ)"]
    G --> H["Lỗi giữa chừng → cần fix 'restore', 'rebind'"]
```

Hai lỗi gốc:
- **Luật quá cứng** nên Orchestrator đi vòng qua tool.
- **Dữ liệu ở 2 nơi** nên đi vòng xong thì lệch.

Lịch sử fix cho thấy đúng mẫu này: *"bind the Run before acting"*, *"restore the gated Task's status after a gate"*, *"do not bind the Run for a worker's precheck"*, *"bind it once in solo"*.

## Bảng vấn đề → quyết định

| # | Vấn đề thật (nguồn) | Gốc | Quyết định | Chi tiết |
|---|---|---|---|---|
| 1 | `gate open gate1` refuse khi chưa có Task (meeting-bot, project-membership-qa); `team review` refuse reviewer cùng tier (mcp-batch-reads, 2 lần); `team accept` refuse vì có Task local-test chen vào; `team review` refuse "reviewer Task already follows" nên phải dùng `start --reuse` | Policy bị code cứng thành refusal | Tách mechanism khỏi policy | [policies.md](policies.md) |
| 2 | Phải chạy `orca orchestration run-use` trước mỗi lệnh, lỗi `consumer_fenced`, "coordinator binds one Run at a time" | Lệnh phụ thuộc trạng thái session | Lệnh stateless, context resolver | [architecture.md](architecture.md) |
| 3 | `team submit` refuse vì run.json "recorded before the current CLI format"; gate phải mở tay rồi restore status | Hai nguồn sự thật, schema không version | Một chủ cho mỗi dữ liệu, event log có version | [data.md](data.md) |
| 4 | Không có role QC nên phải gọi `orca … worker-start`; cập nhật tracker Jizen bằng tay 7 lần; tạo PR bằng tay | Role và tích hợp nằm trong code | Role là dữ liệu, tích hợp là hook | [extensions.md](extensions.md) |
| 5 | Catalog thuộc nhiều tier nên bắt buộc `--tier`; `init --branch` tạo `<branch>-2` thay vì dùng lại branch | Mơ hồ thì refuse hoặc tạo mới | Mặc định theo quy tắc, mọi thao tác tạo là "ensure" | [architecture.md](architecture.md) |
| 6 | Retro đếm tay: "ran integration by hand 5 times", "refused twice" | Không có dữ liệu để truy vấn | Event log trong SQLite, retro bằng SQL | [data.md](data.md) |

## Ngoài phạm vi CLI

Retro còn ghi nhận nhiều vấn đề môi trường mà CLI không sửa được: sandbox chặn Docker, Cypress, network; DB dùng chung bị branch khác migrate; test phụ thuộc thời gian bị flaky. Những vấn đề này thuộc config dự án và `.team/scripts`. CLI chỉ chạy chúng qua hook ([extensions.md](extensions.md)).
