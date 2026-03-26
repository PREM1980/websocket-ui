import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { Subject, merge } from 'rxjs';
import { takeUntil, map } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';

interface LogEntry {
  timestamp: Date;
  eventType: string;
  detail: string;
  cssClass: string;
}

@Component({
  selector: 'app-message-log',
  templateUrl: './message-log.component.html',
  styleUrls: ['./message-log.component.scss']
})
export class MessageLogComponent implements OnInit, OnDestroy, AfterViewChecked {
  entries: LogEntry[] = [];

  @ViewChild('logContainer') logContainer!: ElementRef;

  private readonly destroy$ = new Subject<void>();
  private shouldScroll = false;

  constructor(private readonly websocketService: WebsocketService) {}

  ngOnInit(): void {
    // Accumulate agent_message_delta into a single growing entry
    this.websocketService.agentMessageDelta$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      const last = this.entries[this.entries.length - 1];
      if (last?.eventType === 'agent_message_delta') {
        last.detail += msg.text ?? '';
      } else {
        this.entries.push({ timestamp: new Date(), eventType: 'agent_message_delta', detail: msg.text ?? '', cssClass: 'log-agent' });
      }
      this.shouldScroll = true;
    });

    // All other events as individual entries
    merge(
      this.websocketService.welcome$.pipe(map(m => this.toLogEntry('welcome', m))),
      this.websocketService.agentStarted$.pipe(map(m => this.toLogEntry('agent_started', m))),
      this.websocketService.agentMessage$.pipe(map(m => this.toLogEntry('agent_message', m))),
      this.websocketService.agentDone$.pipe(map(m => this.toLogEntry('agent_done', m))),
      this.websocketService.agentError$.pipe(map(m => this.toLogEntry('agent_error', m))),
      this.websocketService.toolApprovalRequest$.pipe(map(m => this.toLogEntry('tool_approval_request', m))),
      this.websocketService.toolApproved$.pipe(map(m => this.toLogEntry('tool_approved', m))),
      this.websocketService.toolRejected$.pipe(map(m => this.toLogEntry('tool_rejected', m))),
      this.websocketService.sessionCancelled$.pipe(map(m => this.toLogEntry('session_cancelled', m))),
      this.websocketService.error$.pipe(map(m => this.toLogEntry('error', m))),
      this.websocketService.disconnect$.pipe(map(() => this.toLogEntry('disconnect', { message: 'Connection lost.' }))),
    ).pipe(takeUntil(this.destroy$)).subscribe(entry => {
      this.entries.push(entry);
      this.shouldScroll = true;
    });
  }

  ngAfterViewChecked(): void {
    if (this.shouldScroll && this.logContainer) {
      this.logContainer.nativeElement.scrollTop = this.logContainer.nativeElement.scrollHeight;
      this.shouldScroll = false;
    }
  }

  private toLogEntry(eventType: string, msg: any): LogEntry {
    const timestamp = new Date(msg?.timestamp ?? Date.now());
    let detail = '';
    let cssClass = 'log-info';

    switch (eventType) {
      case 'welcome':
      case 'agent_started':
        detail = msg.message ?? '';
        break;
      case 'tool_approval_request':
        detail = `${msg.tool_name}: ${JSON.stringify(msg.tool_input).substring(0, 80)}`;
        cssClass = 'log-tool';
        break;
      case 'tool_approved':
        detail = msg.tool_name ?? '';
        cssClass = 'log-tool';
        break;
      case 'tool_rejected':
        detail = `${msg.tool_name}: ${msg.reason ?? ''}`;
        cssClass = 'log-tool';
        break;
      case 'agent_message':
        detail = msg.text ?? '';
        cssClass = 'log-agent';
        break;
      case 'agent_done':
        detail = msg.stop_reason ?? '';
        cssClass = 'log-done';
        break;
      case 'agent_error':
      case 'error':
      case 'disconnect':
        detail = msg.message ?? '';
        cssClass = 'log-error';
        break;
      case 'session_cancelled':
        detail = 'Session cancelled.';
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
