# Server Agent UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the existing Angular stub components to `server_agent.py` at `ws://localhost:8766/ws`, implementing the full agent prompt → tool approval → message log workflow.

**Architecture:** Typed filtered observables (`serverEvent$`, `toolApprovalRequest$`) on the existing singleton `WebsocketService`. All three components inject the service directly — no new services needed. `ChatComponent` owns the single `connect()` call; `ToolApprovalComponent` and `MessageLogComponent` only subscribe. Disconnect events use a synthetic `DISCONNECTED` event type (distinct from server-sent `ERROR`) so `ChatComponent` can keep the input disabled on disconnect while re-enabling it on server errors.

**Tech Stack:** Angular 13, RxJS 6 (`Subject`, `filter`, `takeUntil`), Karma/Jasmine for tests.

**Spec:** `docs/superpowers/specs/2026-03-21-server-agent-ui-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `src/environments/environment.ts` | Modify | Fix WebSocket URL |
| `src/app/models/events.model.ts` | Modify | Replace with `ServerMessage` + `LogEntry` interfaces (no existing consumers) |
| `src/app/services/websocket.service.ts` | Modify | Add `serverEvent$`, `toolApprovalRequest$`, synthetic `DISCONNECTED` on close |
| `src/app/services/websocket.service.spec.ts` | Create | Test observable filtering + disconnect synthetic event |
| `src/app/components/chat/chat.component.ts` | Modify | RUN_AGENT protocol, agent state, disconnect state |
| `src/app/components/chat/chat.component.html` | Modify | Prompt input + status |
| `src/app/components/chat/chat.component.scss` | Modify | Status styling |
| `src/app/components/chat/chat.component.spec.ts` | Create | Test send/state transitions including AGENT_ERROR + disconnect |
| `src/app/components/tool-approval/tool-approval.component.ts` | Modify | Wire APPROVE/REJECT to WebSocket |
| `src/app/components/tool-approval/tool-approval.component.html` | Modify | Show/hide panel, formatted JSON |
| `src/app/components/tool-approval/tool-approval.component.scss` | Modify | Approve/reject button styles |
| `src/app/components/tool-approval/tool-approval.component.spec.ts` | Create | Test panel show/hide, send actions |
| `src/app/components/message-log/message-log.component.ts` | Modify | Subscribe to all events, build log entries |
| `src/app/components/message-log/message-log.component.html` | Modify | Scrollable event list |
| `src/app/components/message-log/message-log.component.scss` | Modify | Color-coded rows |
| `src/app/components/message-log/message-log.component.spec.ts` | Create | Test log entries, CSS classes |
| `src/app/app.component.html` | Modify | Minor title/layout cleanup |

---

## Task 1: Fix environment URL and update models

**Files:**
- Modify: `src/environments/environment.ts`
- Modify: `src/app/models/events.model.ts`

- [ ] **Step 1: Fix WebSocket URL in environment.ts**

The existing value `ws://localhost:8766` is missing the `/ws` path and causes a silent connection failure:

```typescript
// src/environments/environment.ts
export const environment = {
  production: false,
  websocketUrl: 'ws://localhost:8766/ws',
};
```

- [ ] **Step 2: Replace events.model.ts with updated interfaces**

No other files import from `events.model.ts` — safe to replace entirely:

```typescript
// src/app/models/events.model.ts
export interface ServerMessage {
  event: string;
  timestamp?: string;
  [key: string]: any;
}

export interface LogEntry {
  timestamp: Date;
  eventType: string;
  detail: string;
  cssClass: string;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/environments/environment.ts src/app/models/events.model.ts
git commit -m "fix: correct websocket URL to ws://localhost:8766/ws and update models"
```

---

## Task 2: Update WebsocketService with typed observables

**Files:**
- Modify: `src/app/services/websocket.service.ts`
- Create: `src/app/services/websocket.service.spec.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// src/app/services/websocket.service.spec.ts
import { TestBed } from '@angular/core/testing';
import { WebsocketService } from './websocket.service';

describe('WebsocketService', () => {
  let service: WebsocketService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(WebsocketService);
  });

  it('should expose serverEvent$', () => {
    expect(service.serverEvent$).toBeTruthy();
  });

  it('should expose toolApprovalRequest$', () => {
    expect(service.toolApprovalRequest$).toBeTruthy();
  });

  it('serverEvent$ emits all messages', (done) => {
    const msg = { event: 'WELCOME', message: 'hello' };
    service.serverEvent$.subscribe(received => {
      expect(received).toEqual(msg);
      done();
    });
    (service as any).messageSubject.next(msg);
  });

  it('toolApprovalRequest$ only emits TOOL_APPROVAL_REQUEST events', (done) => {
    const approval = { event: 'TOOL_APPROVAL_REQUEST', tool_name: 'Bash', tool_input: {}, tool_use_id: 'abc' };
    const other = { event: 'AGENT_MESSAGE', text: 'hello' };
    const received: any[] = [];

    service.toolApprovalRequest$.subscribe(msg => received.push(msg));
    (service as any).messageSubject.next(other);
    (service as any).messageSubject.next(approval);

    setTimeout(() => {
      expect(received.length).toBe(1);
      expect(received[0]).toEqual(approval);
      done();
    }, 0);
  });

  it('serverEvent$ emits synthetic DISCONNECTED event when socket closes', (done) => {
    service.serverEvent$.subscribe(msg => {
      expect(msg.event).toBe('DISCONNECTED');
      expect(msg.message).toBe('Connection lost. Please reload.');
      done();
    });
    (service as any).messageSubject.next({ event: 'DISCONNECTED', message: 'Connection lost. Please reload.' });
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd /Users/premlakshmanan/duplo-projects/agents/websocket-ui
npx ng test --include='src/app/services/websocket.service.spec.ts' --watch=false
```

Expected: FAIL — `serverEvent$` and `toolApprovalRequest$` do not exist yet.

- [ ] **Step 3: Implement the updated WebsocketService**

```typescript
// src/app/services/websocket.service.ts
import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { filter } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class WebsocketService {
  private socket!: WebSocket;
  private messageSubject: Subject<any> = new Subject<any>();

  public readonly serverEvent$ = this.messageSubject.asObservable();
  public readonly toolApprovalRequest$ = this.serverEvent$.pipe(
    filter((msg: any) => msg.event === 'TOOL_APPROVAL_REQUEST')
  );

  public connect(url: string): void {
    this.socket = new WebSocket(url);

    this.socket.onopen = () => {
      console.log('WebSocket connection established');
    };

    this.socket.onmessage = (event: MessageEvent) => {
      const message = JSON.parse(event.data);
      this.messageSubject.next(message);
    };

    this.socket.onclose = () => {
      console.log('WebSocket connection closed');
      this.messageSubject.next({ event: 'DISCONNECTED', message: 'Connection lost. Please reload.' });
    };

    this.socket.onerror = (error: Event) => {
      console.error('WebSocket error:', error);
    };
  }

  public sendMessage(message: any): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    } else {
      console.error('WebSocket is not open. Unable to send message.');
    }
  }

  public get messages$() {
    return this.serverEvent$;
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx ng test --include='src/app/services/websocket.service.spec.ts' --watch=false
```

Expected: 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/services/websocket.service.ts src/app/services/websocket.service.spec.ts
git commit -m "feat: add serverEvent$ and toolApprovalRequest$ observables to WebsocketService"
```

---

## Task 3: Update ChatComponent

**Files:**
- Modify: `src/app/components/chat/chat.component.ts`
- Modify: `src/app/components/chat/chat.component.html`
- Modify: `src/app/components/chat/chat.component.scss`
- Create: `src/app/components/chat/chat.component.spec.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// src/app/components/chat/chat.component.spec.ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { ChatComponent } from './chat.component';
import { WebsocketService } from '../../services/websocket.service';

describe('ChatComponent', () => {
  let component: ChatComponent;
  let fixture: ComponentFixture<ChatComponent>;
  let mockService: jasmine.SpyObj<WebsocketService>;
  let serverEvent$: Subject<any>;

  beforeEach(async () => {
    serverEvent$ = new Subject();
    mockService = jasmine.createSpyObj('WebsocketService', ['connect', 'sendMessage'], {
      serverEvent$: serverEvent$.asObservable()
    });

    await TestBed.configureTestingModule({
      declarations: [ChatComponent],
      imports: [FormsModule],
      providers: [{ provide: WebsocketService, useValue: mockService }]
    }).compileComponents();

    fixture = TestBed.createComponent(ChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should call connect on init', () => {
    expect(mockService.connect).toHaveBeenCalledWith(jasmine.stringContaining('ws://'));
  });

  it('should send RUN_AGENT with prompt on runAgent()', () => {
    component.prompt = 'list files';
    component.runAgent();
    expect(mockService.sendMessage).toHaveBeenCalledWith({ action: 'RUN_AGENT', prompt: 'list files' });
  });

  it('should clear prompt after sending', () => {
    component.prompt = 'list files';
    component.runAgent();
    expect(component.prompt).toBe('');
  });

  it('should not send when prompt is empty', () => {
    component.prompt = '   ';
    component.runAgent();
    expect(mockService.sendMessage).not.toHaveBeenCalled();
  });

  it('should not send when isRunning is true', () => {
    component.isRunning = true;
    component.prompt = 'list files';
    component.runAgent();
    expect(mockService.sendMessage).not.toHaveBeenCalled();
  });

  it('should set isRunning and statusMessage on AGENT_STARTED', () => {
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    expect(component.isRunning).toBeTrue();
    expect(component.statusMessage).toBe('Agent running...');
  });

  it('should clear isRunning and statusMessage on AGENT_DONE', () => {
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    serverEvent$.next({ event: 'AGENT_DONE', stop_reason: 'end_turn' });
    expect(component.isRunning).toBeFalse();
    expect(component.statusMessage).toBe('');
  });

  it('should clear isRunning and show message on AGENT_ERROR', () => {
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    serverEvent$.next({ event: 'AGENT_ERROR', message: 'agent crashed' });
    expect(component.isRunning).toBeFalse();
    expect(component.statusMessage).toBe('agent crashed');
  });

  it('should clear isRunning and show error message on server ERROR', () => {
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    serverEvent$.next({ event: 'ERROR', message: 'something went wrong' });
    expect(component.isRunning).toBeFalse();
    expect(component.statusMessage).toBe('something went wrong');
  });

  it('should keep isRunning true and show disconnect message on DISCONNECTED', () => {
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    serverEvent$.next({ event: 'DISCONNECTED', message: 'Connection lost. Please reload.' });
    expect(component.isRunning).toBeTrue();
    expect(component.statusMessage).toBe('Connection lost. Please reload.');
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx ng test --include='src/app/components/chat/chat.component.spec.ts' --watch=false
```

Expected: FAIL — `prompt`, `isRunning`, `statusMessage`, `runAgent()` do not exist yet.

- [ ] **Step 3: Implement updated ChatComponent TypeScript**

```typescript
// src/app/components/chat/chat.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-chat',
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss']
})
export class ChatComponent implements OnInit, OnDestroy {
  prompt: string = '';
  isRunning: boolean = false;
  statusMessage: string = '';

  private destroy$ = new Subject<void>();

  constructor(private websocketService: WebsocketService) {}

  ngOnInit(): void {
    this.websocketService.connect(environment.websocketUrl);
    this.websocketService.serverEvent$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      switch (msg.event) {
        case 'AGENT_STARTED':
          this.isRunning = true;
          this.statusMessage = 'Agent running...';
          break;
        case 'AGENT_DONE':
          this.isRunning = false;
          this.statusMessage = '';
          break;
        case 'AGENT_ERROR':
        case 'ERROR':
          this.isRunning = false;
          this.statusMessage = msg.message || 'An error occurred.';
          break;
        case 'DISCONNECTED':
          // Keep isRunning = true so input stays disabled; user must reload
          this.statusMessage = msg.message || 'Connection lost. Please reload.';
          break;
      }
    });
  }

  runAgent(): void {
    if (this.prompt.trim() && !this.isRunning) {
      this.websocketService.sendMessage({ action: 'RUN_AGENT', prompt: this.prompt.trim() });
      this.prompt = '';
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
```

- [ ] **Step 4: Implement updated ChatComponent template**

```html
<!-- src/app/components/chat/chat.component.html -->
<div class="chat-container">
  <h2>Agent Prompt</h2>
  <div class="input-area">
    <input
      type="text"
      [(ngModel)]="prompt"
      (keyup.enter)="runAgent()"
      placeholder="Ask the agent..."
      [disabled]="isRunning"
    />
    <button (click)="runAgent()" [disabled]="isRunning">Run</button>
  </div>
  <div class="status" *ngIf="statusMessage">{{ statusMessage }}</div>
</div>
```

- [ ] **Step 5: Implement updated ChatComponent styles**

```scss
// src/app/components/chat/chat.component.scss
.chat-container {
  padding: 16px;
  border-bottom: 1px solid #ddd;
}

.input-area {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.input-area input {
  flex: 1;
  padding: 10px;
  border: 1px solid #ccc;
  border-radius: 5px;
  font-size: 14px;
}

.input-area input:disabled {
  background: #f5f5f5;
  cursor: not-allowed;
}

.input-area button {
  padding: 10px 20px;
  border: none;
  border-radius: 5px;
  background-color: #007bff;
  color: white;
  cursor: pointer;
  font-size: 14px;
}

.input-area button:disabled {
  background-color: #aaa;
  cursor: not-allowed;
}

.input-area button:hover:not(:disabled) {
  background-color: #0056b3;
}

.status {
  margin-top: 8px;
  font-size: 13px;
  color: #666;
  font-style: italic;
}
```

- [ ] **Step 6: Run tests to confirm they pass**

```bash
npx ng test --include='src/app/components/chat/chat.component.spec.ts' --watch=false
```

Expected: 10 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/components/chat/
git commit -m "feat: wire ChatComponent to server_agent.py RUN_AGENT protocol"
```

---

## Task 4: Update ToolApprovalComponent

**Files:**
- Modify: `src/app/components/tool-approval/tool-approval.component.ts`
- Modify: `src/app/components/tool-approval/tool-approval.component.html`
- Modify: `src/app/components/tool-approval/tool-approval.component.scss`
- Create: `src/app/components/tool-approval/tool-approval.component.spec.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// src/app/components/tool-approval/tool-approval.component.spec.ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ToolApprovalComponent } from './tool-approval.component';
import { WebsocketService } from '../../services/websocket.service';

describe('ToolApprovalComponent', () => {
  let component: ToolApprovalComponent;
  let fixture: ComponentFixture<ToolApprovalComponent>;
  let mockService: jasmine.SpyObj<WebsocketService>;
  let serverEvent$: Subject<any>;
  let toolApprovalRequest$: Subject<any>;

  beforeEach(async () => {
    serverEvent$ = new Subject();
    toolApprovalRequest$ = new Subject();
    mockService = jasmine.createSpyObj('WebsocketService', ['sendMessage'], {
      serverEvent$: serverEvent$.asObservable(),
      toolApprovalRequest$: toolApprovalRequest$.asObservable()
    });

    await TestBed.configureTestingModule({
      declarations: [ToolApprovalComponent],
      providers: [{ provide: WebsocketService, useValue: mockService }]
    }).compileComponents();

    fixture = TestBed.createComponent(ToolApprovalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should start with pendingApproval as null', () => {
    expect(component.pendingApproval).toBeNull();
  });

  it('should set pendingApproval on TOOL_APPROVAL_REQUEST', () => {
    const req = { event: 'TOOL_APPROVAL_REQUEST', tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: 'abc' };
    toolApprovalRequest$.next(req);
    expect(component.pendingApproval).toEqual(req);
  });

  it('should send APPROVE and clear pendingApproval on approveTool()', () => {
    component.pendingApproval = { tool_name: 'Bash', tool_input: { command: 'ls' } };
    component.approveTool();
    expect(mockService.sendMessage).toHaveBeenCalledWith({ action: 'APPROVE' });
    expect(component.pendingApproval).toBeNull();
  });

  it('should send REJECT and clear pendingApproval on rejectTool()', () => {
    component.pendingApproval = { tool_name: 'Bash', tool_input: { command: 'ls' } };
    component.rejectTool();
    expect(mockService.sendMessage).toHaveBeenCalledWith({ action: 'REJECT' });
    expect(component.pendingApproval).toBeNull();
  });

  it('should clear pendingApproval on TOOL_APPROVED (server-side resolution)', () => {
    component.pendingApproval = { tool_name: 'Bash', tool_input: {} };
    serverEvent$.next({ event: 'TOOL_APPROVED', tool_name: 'Bash' });
    expect(component.pendingApproval).toBeNull();
  });

  it('should clear pendingApproval on TOOL_REJECTED (timeout)', () => {
    component.pendingApproval = { tool_name: 'Bash', tool_input: {} };
    serverEvent$.next({ event: 'TOOL_REJECTED', tool_name: 'Bash', reason: 'Approval timed out.' });
    expect(component.pendingApproval).toBeNull();
  });

  it('formattedToolInput returns formatted JSON string', () => {
    component.pendingApproval = { tool_input: { command: 'ls', path: '.' } };
    expect(component.formattedToolInput).toBe(JSON.stringify({ command: 'ls', path: '.' }, null, 2));
  });

  it('formattedToolInput returns empty object JSON when tool_input is absent', () => {
    component.pendingApproval = {};
    expect(component.formattedToolInput).toBe('{}');
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx ng test --include='src/app/components/tool-approval/tool-approval.component.spec.ts' --watch=false
```

Expected: FAIL — `pendingApproval`, `approveTool()`, `rejectTool()`, `formattedToolInput` wired to WebSocket don't exist yet.

- [ ] **Step 3: Implement updated ToolApprovalComponent TypeScript**

```typescript
// src/app/components/tool-approval/tool-approval.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';

@Component({
  selector: 'app-tool-approval',
  templateUrl: './tool-approval.component.html',
  styleUrls: ['./tool-approval.component.scss']
})
export class ToolApprovalComponent implements OnInit, OnDestroy {
  pendingApproval: any = null;

  private destroy$ = new Subject<void>();

  constructor(private websocketService: WebsocketService) {}

  ngOnInit(): void {
    this.websocketService.toolApprovalRequest$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      this.pendingApproval = msg;
    });

    this.websocketService.serverEvent$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      if (msg.event === 'TOOL_APPROVED' || msg.event === 'TOOL_REJECTED') {
        this.pendingApproval = null;
      }
    });
  }

  get formattedToolInput(): string {
    return JSON.stringify(this.pendingApproval?.tool_input ?? {}, null, 2);
  }

  approveTool(): void {
    this.websocketService.sendMessage({ action: 'APPROVE' });
    this.pendingApproval = null;
  }

  rejectTool(): void {
    this.websocketService.sendMessage({ action: 'REJECT' });
    this.pendingApproval = null;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
```

- [ ] **Step 4: Implement updated ToolApprovalComponent template**

```html
<!-- src/app/components/tool-approval/tool-approval.component.html -->
<div class="tool-approval" *ngIf="pendingApproval">
  <h2>Tool Approval Required</h2>
  <p>The agent wants to use a tool. Please review and approve or reject:</p>
  <div class="tool-request">
    <h3>Tool: <span class="tool-name">{{ pendingApproval.tool_name }}</span></h3>
    <pre class="tool-input">{{ formattedToolInput }}</pre>
  </div>
  <div class="approval-buttons">
    <button class="approve" (click)="approveTool()">Approve</button>
    <button class="reject" (click)="rejectTool()">Reject</button>
  </div>
</div>
```

- [ ] **Step 5: Implement updated ToolApprovalComponent styles**

```scss
// src/app/components/tool-approval/tool-approval.component.scss
.tool-approval {
  padding: 16px;
  border: 2px solid #f0ad4e;
  border-radius: 6px;
  background-color: #fffdf0;
  margin: 8px 0;
}

.tool-approval h2 {
  margin-bottom: 8px;
  color: #856404;
}

.tool-request {
  margin: 12px 0;
}

.tool-name {
  font-family: monospace;
  background: #eee;
  padding: 2px 6px;
  border-radius: 3px;
}

.tool-input {
  background: #1e1e1e;
  color: #d4d4d4;
  padding: 12px;
  border-radius: 4px;
  font-size: 13px;
  overflow-x: auto;
  max-height: 200px;
  overflow-y: auto;
}

.approval-buttons {
  display: flex;
  gap: 12px;
}

.approval-buttons button {
  padding: 10px 24px;
  font-size: 15px;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  font-weight: bold;
}

.approve {
  background-color: #28a745;
  color: white;
}

.approve:hover {
  background-color: #1e7e34;
}

.reject {
  background-color: #dc3545;
  color: white;
}

.reject:hover {
  background-color: #bd2130;
}
```

- [ ] **Step 6: Run tests to confirm they pass**

```bash
npx ng test --include='src/app/components/tool-approval/tool-approval.component.spec.ts' --watch=false
```

Expected: 8 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/components/tool-approval/
git commit -m "feat: wire ToolApprovalComponent to APPROVE/REJECT WebSocket protocol"
```

---

## Task 5: Update MessageLogComponent

**Files:**
- Modify: `src/app/components/message-log/message-log.component.ts`
- Modify: `src/app/components/message-log/message-log.component.html`
- Modify: `src/app/components/message-log/message-log.component.scss`
- Create: `src/app/components/message-log/message-log.component.spec.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// src/app/components/message-log/message-log.component.spec.ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { MessageLogComponent } from './message-log.component';
import { WebsocketService } from '../../services/websocket.service';

describe('MessageLogComponent', () => {
  let component: MessageLogComponent;
  let fixture: ComponentFixture<MessageLogComponent>;
  let mockService: jasmine.SpyObj<WebsocketService>;
  let serverEvent$: Subject<any>;

  beforeEach(async () => {
    serverEvent$ = new Subject();
    mockService = jasmine.createSpyObj('WebsocketService', [], {
      serverEvent$: serverEvent$.asObservable()
    });

    await TestBed.configureTestingModule({
      declarations: [MessageLogComponent],
      providers: [{ provide: WebsocketService, useValue: mockService }]
    }).compileComponents();

    fixture = TestBed.createComponent(MessageLogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should start with empty entries', () => {
    expect(component.entries.length).toBe(0);
  });

  it('should add entry for WELCOME', () => {
    serverEvent$.next({ event: 'WELCOME', message: 'Connected' });
    expect(component.entries.length).toBe(1);
    expect(component.entries[0].eventType).toBe('WELCOME');
    expect(component.entries[0].detail).toBe('Connected');
  });

  it('should assign log-agent class for AGENT_MESSAGE', () => {
    serverEvent$.next({ event: 'AGENT_MESSAGE', text: 'hello from agent' });
    expect(component.entries[0].cssClass).toBe('log-agent');
    expect(component.entries[0].detail).toBe('hello from agent');
  });

  it('should assign log-tool class for TOOL_APPROVAL_REQUEST', () => {
    serverEvent$.next({ event: 'TOOL_APPROVAL_REQUEST', tool_name: 'Bash', tool_input: { command: 'ls' } });
    expect(component.entries[0].cssClass).toBe('log-tool');
  });

  it('should assign log-done class for AGENT_DONE', () => {
    serverEvent$.next({ event: 'AGENT_DONE', stop_reason: 'end_turn' });
    expect(component.entries[0].cssClass).toBe('log-done');
    expect(component.entries[0].detail).toBe('end_turn');
  });

  it('should assign log-error class for ERROR', () => {
    serverEvent$.next({ event: 'ERROR', message: 'boom' });
    expect(component.entries[0].cssClass).toBe('log-error');
  });

  it('should assign log-error class for AGENT_ERROR', () => {
    serverEvent$.next({ event: 'AGENT_ERROR', message: 'agent failed' });
    expect(component.entries[0].cssClass).toBe('log-error');
  });

  it('should use client-side timestamp when server provides no timestamp field', () => {
    const before = Date.now();
    serverEvent$.next({ event: 'AGENT_ERROR', message: 'fail' });
    const after = Date.now();
    const ts = component.entries[0].timestamp.getTime();
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });

  it('should accumulate multiple entries in order', () => {
    serverEvent$.next({ event: 'WELCOME', message: 'hi' });
    serverEvent$.next({ event: 'AGENT_STARTED', message: 'go' });
    serverEvent$.next({ event: 'AGENT_DONE', stop_reason: 'end_turn' });
    expect(component.entries.length).toBe(3);
    expect(component.entries.map(e => e.eventType)).toEqual(['WELCOME', 'AGENT_STARTED', 'AGENT_DONE']);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx ng test --include='src/app/components/message-log/message-log.component.spec.ts' --watch=false
```

Expected: FAIL — `entries` array and `toLogEntry()` logic don't exist yet.

- [ ] **Step 3: Implement updated MessageLogComponent TypeScript**

```typescript
// src/app/components/message-log/message-log.component.ts
import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';
import { LogEntry } from '../../models/events.model';

@Component({
  selector: 'app-message-log',
  templateUrl: './message-log.component.html',
  styleUrls: ['./message-log.component.scss']
})
export class MessageLogComponent implements OnInit, OnDestroy, AfterViewChecked {
  entries: LogEntry[] = [];

  @ViewChild('logContainer') logContainer!: ElementRef;

  private destroy$ = new Subject<void>();
  private shouldScroll = false;

  constructor(private websocketService: WebsocketService) {}

  ngOnInit(): void {
    this.websocketService.serverEvent$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      this.entries.push(this.toLogEntry(msg));
      this.shouldScroll = true;
    });
  }

  ngAfterViewChecked(): void {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  private scrollToBottom(): void {
    if (this.logContainer) {
      this.logContainer.nativeElement.scrollTop = this.logContainer.nativeElement.scrollHeight;
    }
  }

  private toLogEntry(msg: any): LogEntry {
    const timestamp = new Date(msg.timestamp ? msg.timestamp : Date.now());
    const eventType = msg.event || 'UNKNOWN';
    let detail = '';
    let cssClass = 'log-info';

    switch (eventType) {
      case 'WELCOME':
      case 'AGENT_STARTED':
        detail = msg.message || '';
        cssClass = 'log-info';
        break;
      case 'TOOL_APPROVAL_REQUEST':
        detail = `${msg.tool_name}: ${JSON.stringify(msg.tool_input).substring(0, 80)}`;
        cssClass = 'log-tool';
        break;
      case 'TOOL_APPROVED':
        detail = msg.tool_name || '';
        cssClass = 'log-tool';
        break;
      case 'TOOL_REJECTED':
        detail = `${msg.tool_name}: ${msg.reason || ''}`;
        cssClass = 'log-tool';
        break;
      case 'AGENT_MESSAGE':
        detail = msg.text || '';
        cssClass = 'log-agent';
        break;
      case 'AGENT_DONE':
        detail = msg.stop_reason || '';
        cssClass = 'log-done';
        break;
      case 'AGENT_ERROR':
      case 'ERROR':
      case 'DISCONNECTED':
        detail = msg.message || '';
        cssClass = 'log-error';
        break;
    }

    return { timestamp, eventType, detail, cssClass };
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
```

- [ ] **Step 4: Implement updated MessageLogComponent template**

```html
<!-- src/app/components/message-log/message-log.component.html -->
<div class="log-wrapper">
  <h2>Event Log</h2>
  <div class="log-container" #logContainer>
    <div *ngFor="let entry of entries" class="log-entry" [ngClass]="entry.cssClass">
      <span class="log-timestamp">{{ entry.timestamp | date:'HH:mm:ss' }}</span>
      <span class="log-event-type">{{ entry.eventType }}</span>
      <span class="log-detail">{{ entry.detail }}</span>
    </div>
    <div *ngIf="entries.length === 0" class="log-empty">No events yet. Run an agent prompt above.</div>
  </div>
</div>
```

- [ ] **Step 5: Implement updated MessageLogComponent styles**

```scss
// src/app/components/message-log/message-log.component.scss
.log-wrapper {
  padding: 16px;
}

.log-container {
  height: 400px;
  overflow-y: auto;
  border: 1px solid #ccc;
  border-radius: 5px;
  padding: 8px;
  background: #1e1e1e;
  font-family: 'Courier New', monospace;
  font-size: 13px;
}

.log-entry {
  display: flex;
  gap: 12px;
  padding: 4px 2px;
  border-bottom: 1px solid #2a2a2a;
  color: #cccccc;
  line-height: 1.4;
}

.log-timestamp {
  color: #777;
  min-width: 72px;
  flex-shrink: 0;
}

.log-event-type {
  min-width: 200px;
  flex-shrink: 0;
  font-weight: bold;
}

.log-detail {
  flex: 1;
  word-break: break-word;
  white-space: pre-wrap;
}

.log-empty {
  color: #555;
  font-style: italic;
  padding: 8px;
}

.log-agent .log-event-type,
.log-agent .log-detail { color: #88aaff; }

.log-tool .log-event-type,
.log-tool .log-detail { color: #ffcc44; }

.log-done .log-event-type,
.log-done .log-detail { color: #44cc77; }

.log-error .log-event-type,
.log-error .log-detail { color: #ff5555; }

.log-info .log-event-type,
.log-info .log-detail { color: #aaaaaa; }
```

- [ ] **Step 6: Run tests to confirm they pass**

```bash
npx ng test --include='src/app/components/message-log/message-log.component.spec.ts' --watch=false
```

Expected: 9 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/components/message-log/
git commit -m "feat: wire MessageLogComponent to display all server agent events"
```

---

## Task 6: Update AppComponent and verify end-to-end

**Files:**
- Modify: `src/app/app.component.html`

- [ ] **Step 1: Update AppComponent template**

```html
<!-- src/app/app.component.html -->
<div class="container">
  <h1>DuploCloud Agent</h1>
  <app-chat></app-chat>
  <app-tool-approval></app-tool-approval>
  <app-message-log></app-message-log>
</div>
```

- [ ] **Step 2: Run the full test suite**

```bash
npx ng test --watch=false
```

Expected: All tests PASS (no failures).

- [ ] **Step 3: Start the dev server and verify manually**

First, start `server_agent.py`:
```bash
cd /Users/premlakshmanan/duplo-projects/agents/websocket
python server_agent.py
```

Confirm the Angular dev server is already running on port 4200, then open `http://localhost:4200` and verify:
1. Page shows "Agent Prompt" input, no tool panel visible, empty event log
2. Enter a prompt and click **Run** → input disables, status shows "Agent running...", AGENT_STARTED appears in log
3. Tool Approval panel appears with tool name + formatted JSON → click **Approve** → panel hides, TOOL_APPROVED appears in log
4. Eventually AGENT_DONE appears in log, input re-enables

- [ ] **Step 4: Commit**

```bash
git add src/app/app.component.html
git commit -m "feat: update AppComponent title for agent UI"
```
