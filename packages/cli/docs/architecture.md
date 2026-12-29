# Kiến trúc

Hai pattern chính:
- **Functional core / imperative shell**: logic quyết định là hàm thuần; I/O nằm ở rìa.
- **Ports & adapters (hexagonal)**: phần lõi chỉ biết interface; adapter thật được chọn ở `main.ts`.

## Các lớp

```mermaid
flowchart TB
    subgraph Shell["shell/: nhận lệnh, in kết quả"]
        S1["app.ts: parse argv"] --> S2["context.ts: cwd → worktree, feature"]
        S3["pipeline.ts"]
        S4["executor.ts"]
    end
    subgraph UC["usecases/: một file mỗi lệnh"]
        U1["decide(snapshot, input) → Decision"]
    end
    subgraph Domain["domain/: thuần, không I/O"]
        D1["fold(events) → RunState"]
        D2["evaluate(policies) → warn / deny"]
        D3["nextSteps(state)"]
    end
    subgraph Ports["ports/: interface"]
        P1["EventStore, Orca, Git, ConfigSource,<br/>Tracker, HookRunner, Telemetry"]
    end
    subgraph Adapters["adapters/: hiện thực"]
        A1["sqlite-store, orca-cli, git-cli,<br/>config-file, integrations, telemetry-sqlite / noop"]
    end
    Main["main.ts: composition root"] --> Shell
    Main --> Adapters
    Shell --> UC --> Domain
    Shell --> Ports
    Adapters --> Ports
```

| Lớp | Được import | Lý do |
|---|---|---|
| `domain/` | không gì cả | Đọc, sửa và test mà không cần Orca hay Git |
| `usecases/` | `domain` | Use case là hàm thuần; không use case nào import use case khác |
| `ports/` | `domain` | Interface dùng type của domain |
| `adapters/` | `ports`, `domain` | Hiện thực port |
| `shell/` | `usecases`, `ports`, `domain` | Điều phối; không biết adapter nào là thật |
| `main.ts` | tất cả | Nơi duy nhất ghép adapter thật vào port |

`eslint.config.mjs` ép bảng này (`boundaries/dependencies`), và cấm `node:*`, `@stricli/*`, `process` trong `domain/` và `usecases/`. Khi một boundary chặn thiết kế đúng, sửa boundary cùng `../README.md` trong cùng một commit.

## Một lệnh chạy qua các lớp

Mọi lệnh ghi đi qua đúng một đường là `runCommand` trong `shell/pipeline.ts`. Lệnh đọc đi qua `runQuery`.

```mermaid
sequenceDiagram
    actor O as Orchestrator
    participant Sh as shell/app.ts
    participant Ctx as shell/context.ts
    participant Orca
    participant DB as EventStore (SQLite)
    participant Dom as domain + usecase
    participant Ex as shell/executor.ts

    O->>Sh: team gate open gate1 --material spec.md
    Sh->>Ctx: resolvePlace()
    Ctx-->>Sh: {worktree, storePath, branch}
    Sh->>Ctx: resolveFeature()
    Ctx->>DB: runs(), khi không có --feature và TEAM_FEATURE
    Ctx-->>Sh: feature
    Sh->>DB: read(feature) → events (runId lấy từ run.started)
    Sh->>Orca: tasks(--run runId)
    Sh->>Dom: fold → Snapshot
    Note over Sh: chưa có run.started: refuse (trừ init)
    Sh->>Dom: evaluate(policies)
    alt deny và không override
        Sh-->>O: refuse + cách sửa (exit 1)
    else
        Sh->>Dom: decide(snapshot, input) → Plan
        Sh->>Ex: applyEffects(Plan.effects)
        Ex->>Orca: createTask / startWorker
        Sh->>DB: append(events) trong một BEGIN IMMEDIATE ngắn
        Sh->>Ex: notify hooks (sau commit)
        Sh->>Ex: applyAfter(Plan.after)
        Sh-->>O: warnings + "next: …"
    end
```

Các điểm cần giữ:
- **Không có bước bind.** Context được tính lại ở mỗi lệnh, `runId` lấy từ event `run.started`, và mọi lệnh Orca truyền `--run`. Session mới chỉ cần gõ lệnh. Chi tiết: [orca-contract.md](orca-contract.md).
- **Feature lấy từ Run đã ghi, không từ tên branch.** Thứ tự: `--feature`, `TEAM_FEATURE`, feature có `branch` trong `run.started` trùng branch hiện tại, rồi Run duy nhất đang mở. Orchestrator làm việc trên `main`, nên tên branch không nói lên feature. Nhiều Run đang mở thì refuse và liệt kê chúng.
- **Chỉ khóa store khi ghi event.** Effect có thể chạy lâu (Orca start worker), nên không giữ lock lúc đó. Hai lệnh cùng ghi một lúc thì xếp hàng (`busy_timeout`). `idem_key` chặn ghi trùng một bước; lệnh đến sau in ra những gì nó đã tạo thừa trong Orca.
- **Hook chạy sau commit**, từ main checkout (chỉ nơi đó có `.team/scripts/`). Hook lỗi chỉ được báo ra, không rollback lệnh.
- **Effect `after` chạy sau hook** (`team submit` gửi `worker_done`). Lỗi thì lệnh exit 1 và event vẫn còn; chạy lại cùng lệnh thấy event đã ghi, không ghi thêm, không chạy lại hook, chỉ chạy lại `after`.

### Giả định và cửa sổ crash

- **Một Orchestrator, dispatch lần lượt.** `one-task-per-ticket` và `max-concurrent-agents` đọc event trước khi chạy effect, nên hai `team dispatch` chạy đồng thời đều có thể qua policy: hai worker trong cùng worktree của một ticket, hoặc quá giới hạn. `idem_key` chỉ bắt được khi cả hai là cùng một bước.
- **Crash giữa lúc worker start và lúc ghi event.** Worker đang chạy nhưng `team` không biết: `team next` vẫn gợi ý dispatch bước đó, và `team submit` của worker này bị refuse hoặc trả lời nhầm Task dispatch lại (cùng round và attempt). Trước khi dispatch lại, tìm worker đó bằng `orca orchestration worker-list --run <id>` và dừng nó trong Orca.

## Plan và effect

`decide` không gọi I/O. Nó trả về `Decision`:

```mermaid
flowchart LR
    D["decide(snapshot, input)"] --> P{"Decision"}
    P -- "plan" --> E["effects: Effect[]<br/>git.ensureBranch, git.moveBranch, orca.createRun,<br/>orca.createTask, orca.startWorker, orca.removeWorktree"]
    P -- "plan" --> V["events: NewEvent[]"]
    P -- "plan" --> A["after: AfterEffect[]<br/>orca.workerDone, sau commit"]
    P -- "refusal" --> R["message + fix"]
    E --> X["executor: chạy lần lượt;<br/>effect sau dùng key của effect trước"]
```

Mỗi effect có `key` mô tả thứ nó tạo, ví dụ `task:<feature>:<ticket>:<role>:<round>`. Effect sau tìm id của effect trước qua key. Effect Git dùng lại thứ đã có: `init --branch` dùng lại branch có sẵn thay vì tạo `-2`. Orca không có key để dùng lại, nên mỗi lần gọi tạo một Run hoặc Task mới; event đã ghi và policy chặn việc gọi lặp. Nếu `worker-start` lỗi thì không event nào được ghi, Task vừa tạo nằm lại trong Orca, và lỗi in ra id cùng cách khôi phục của Orca.

Chỗ mơ hồ được giải bằng quy tắc có thứ tự, không refuse. Ví dụ chọn alias (`domain/pick-alias.ts`): `--catalog`, rồi alias đầu tiên của tier (ưu tiên `prefer` của role). Tier là `--tier`, rồi tier mặc định của role, rồi tier đầu tiên có alias theo thứ tự `work`, `top`, `fast`. Riêng `--tier` chỉ vào tier rỗng thì refuse, vì đó là lựa chọn rõ ràng của người gọi. Lệnh in ra lựa chọn đã dùng.

## Bố cục

```
packages/cli/
  main.ts       composition root
  domain/       events, upcast, state (fold), policy, plan, next, config, pick-alias, snapshot, use-case
  usecases/     gate-open.ts (mẫu lệnh ghi), status.ts (mẫu lệnh đọc)
  ports/        event-store, orca, git, config-source, integrations, telemetry
  adapters/     sqlite-store, orca-cli, git-cli, config-file, integrations, telemetry-sqlite, telemetry-noop, env, exec
  shell/        app, context, pipeline, delivery, executor, observe, instrument, deps
  docs/         tài liệu này
```

Thêm một lệnh: xem mục "Adding a command" trong `../README.md`.
