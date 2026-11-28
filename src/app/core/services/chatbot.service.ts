import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class ChatbotService {
  private readonly api = inject(ApiService);

  sendMessageSimulate(phone: string, message: string, documentUrl?: string, fileName?: string): Observable<any> {
    return this.api.post<any>('chatbot/message', { phone, message, documentUrl, fileName });
  }

  getInteractionsHistory(): Observable<any[]> {
    return this.api.get<any[]>('chatbot/history');
  }
}
