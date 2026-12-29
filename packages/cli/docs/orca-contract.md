# Orca contract

Những gì `team` dựa vào ở Orca, đã kiểm chứng bằng spike ngày 2026-12-29 (Orca 1.4.324, Run `run_c533c1fc79a9`, worker `claude/haiku`). Khi Orca đổi phiên bản, chạy lại spike trước khi đổi adapter (`adapters/orca-cli.ts`).

## Lệnh `team` dùng

Mọi lệnh đều truyền `--json`, và là `orca orchestration <lệnh>` trừ `orca worktree rm`. Các lệnh phía Orchestrator (`run-create`, `task-create`, `task-list`, `worker-start`, `worktree rm`) truyền thêm `--environment local`, và `--run <id>` ở lệnh nào nhận flag này. Riêng `send --type worker_done` của worker không truyền hai flag đó.

| Bước | Lệnh Orca | Trả về (`result`) |
|---|---|---|
| Tạo Run | `run-create --objective <text>` | `runId, objective` |
| Tạo Task | `task-create --run <id> --task-title <text> --spec-file -` (spec qua stdin) | `taskId, status: "ready"` |
| Liệt kê Task | `task-list --run <id>` | `tasks[]: {id, status, title}`; status là một trong `pending, ready, dispatched, completed, failed, blocked` |
| Start worker | `worker-start --run <id> --task <id> --worktree new-child --name <n> --base-branch <b>` hoặc `--worktree path:<p>`, rồi `--agent <a> [--model <m>] [--effort <e>]` | `dispatchId, taskId, runId, agent, model, terminal, workspace` (`<repoId>::<path>`); `new-child` có thêm `baseRef, keptOpen` |
| Worker báo xong | (worker, qua `team submit`) `send --type worker_done --outcome succeeded\|failed --task-id <id> --dispatch-id <id> --report-path <p> --subject <s> --body-file -`. Không truyền `--run`: Dispatch đã xác định Run. Không truyền `--environment`: theo `send --help`, từ một agent flag này chạy lệnh trên server đó và không giao mail; `send` trơn mặc định gửi tới coordinator của worker. Chưa kiểm chứng việc giao mail từ `team submit` với Orca thật | Mail tới Run: `payload: {taskId, dispatchId, outcome, reportPath}` |
| Gửi tiếp việc cho worker đã xong | `send --to dispatch:<id> --subject <s> --body-file <f>` | `delivery: "follow_up"` cùng **`taskId` và `dispatchId` mới** |
| Worker còn sống không | `worker-list --run <id>` | Mỗi dòng có `state, liveness, terminalState` |
| Xóa worktree worker | `orca worktree rm --worktree path:<p> [--force]`. Không có `--force` thì Orca từ chối khi còn file untracked, nên `team close --remove-worktree` truyền nó khi chỉ còn report `.team/` untracked. Orca giữ branch local. Theo `--help` và mã CLI của Orca, chưa chạy với Orca thật | `removed: true` là đã xóa xong. `removing: true` (thêm `stopsCaller: true` khi gọi từ trong worktree đó) mới chỉ bắt đầu và còn có thể lỗi, nên adapter coi là lỗi và không event nào được ghi |

`--spec-file -`, `--worktree path:`, `--effort`, và `send` với `--body-file -` lấy từ `--help` của Orca, chưa chạy trong spike.

## Điều đã kiểm chứng và hệ quả cho thiết kế

| # | Quan sát | Hệ quả |
|---|---|---|
| 1 | `run-create` **giữ** các Run cũ của coordinator, và mail của chúng vẫn đánh thức coordinator. Lệnh không có `--run` dùng Run mới nhất. Chỉ `run-use` mới gỡ các Run khác | Adapter luôn truyền `--run`. Không bao giờ tự gọi `run-use`. Nhận lại Run ở session mới là bước tường minh (`team resume`), vì nó lấy Run khỏi session đang giữ |
| 2 | Orca không có lệnh nào tra Run theo worktree | `runId` lấy từ event `run.started` của feature, không hỏi Orca |
| 3 | `task-create` không có key idempotency: gọi hai lần tạo hai Task | `idem_key` của event `task.dispatched` chặn tạo trùng. `--retry-request <id>` chỉ dùng khi không biết một lệnh ghi đã thành công hay chưa |
| 4 | Payload `worker_done` có `outcome` và `reportPath`, **không có verdict**. `failed` chỉ có nghĩa là worker không làm xong được | Verdict (`implemented`, `pass`, `changes requested`…) đi qua `team submit --verdict` và nằm trong event `report.submitted`. `team submit` ghi event rồi gửi `worker_done` |
| 5 | Gửi tiếp việc cho worker đã xong tạo Task và Dispatch **mới** | Một round fix gửi qua `send` phải ghi `task.dispatched` với id mới lấy từ receipt |
| 6 | Sandbox của worker **chặn ghi ra ngoài workspace** (`/private/tmp`: "operation not permitted") | Report nằm trong workspace của worker, không nằm ở `/tmp` |
| 7 | `node:sqlite` chạy qua Bash ghi được vào `$(git rev-parse --git-common-dir)/team/`, kể cả từ child worktree (`rows 1`, rồi `rows 2` trên cùng DB) | Vị trí `team.db` đúng như thiết kế. Worker gọi `team submit` ghi trực tiếp được |
| 8 | Tool Write của Claude hỏi quyền khi ghi vào `.git` ("sensitive file") | Agent không bao giờ tự ghi vào `.git`. Chỉ CLI ghi DB ở đó |
| 9 | `new-child` tạo worktree từ `refs/remotes/origin/main`, nên không có các commit local chưa push | `team dispatch` truyền `--base-branch` bằng branch của feature, để builder thấy code mới nhất |
| 10 | Một permission prompt của worker đến coordinator dưới dạng `escalation`. `deny` cần `--prompt <approval_id>` | Khi gặp escalation, `team status` hiển thị nó. Duyệt hay từ chối là quyết định của Orchestrator hoặc PO, không tự động |
