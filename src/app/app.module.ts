import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { SocketIoModule, SocketIoConfig } from 'ngx-socket-io';

import { environment } from '../environments/environment';
import { AppComponent } from './app.component';
import { ChatComponent } from './components/chat/chat.component';
import { ToolApprovalComponent } from './components/tool-approval/tool-approval.component';
import { MessageLogComponent } from './components/message-log/message-log.component';

const socketConfig: SocketIoConfig = {
  url: environment.websocketUrl,
  options: {}
};

@NgModule({
  declarations: [
    AppComponent,
    ChatComponent,
    ToolApprovalComponent,
    MessageLogComponent
  ],
  imports: [
    BrowserModule,
    FormsModule,
    HttpClientModule,
    SocketIoModule.forRoot(socketConfig)
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
