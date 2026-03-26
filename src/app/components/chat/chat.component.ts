import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';

@Component({
  selector: 'app-chat',
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss']
})
export class ChatComponent implements OnInit, OnDestroy {
  prompt = '';
  callbackUrl = 'http://localhost:8766/dummy-callback';
  callbackToken = 'dummy';
  isRunning = false;
  statusMessage = '';

  private readonly destroy$ = new Subject<void>();

  constructor(private readonly websocketService: WebsocketService) {}

  ngOnInit(): void {
    this.websocketService.agentStarted$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.isRunning = true;
      this.statusMessage = 'Agent running...';
    });

    this.websocketService.agentDone$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.isRunning = false;
      this.statusMessage = '';
    });

    this.websocketService.agentError$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      this.isRunning = false;
      this.statusMessage = msg.message || 'An error occurred.';
    });

    this.websocketService.error$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      this.isRunning = false;
      this.statusMessage = msg.message || 'An error occurred.';
    });

    this.websocketService.sessionCancelled$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.isRunning = false;
      this.statusMessage = 'Session cancelled.';
    });

    this.websocketService.disconnect$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.statusMessage = 'Connection lost. Please reload.';
    });
  }

  runAgent(): void {
    if (this.prompt.trim() && !this.isRunning) {
      this.websocketService.runAgent(this.prompt.trim(), this.callbackUrl, this.callbackToken);
      this.prompt = '';
    }
  }

  cancelSession(): void {
    this.websocketService.cancelSession();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
