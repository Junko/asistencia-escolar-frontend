import { Component, OnInit, inject, ChangeDetectorRef, ViewChild, ElementRef, AfterViewChecked, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatbotService } from '../../core/services/chatbot.service';
import { AuthService } from '../../core/services/auth.service';

export interface ChatMessage {
  id: string;
  sender: 'parent' | 'bot';
  text: string;
  documentUrl?: string;
  fileName?: string;
  fileType?: 'image' | 'pdf' | 'other';
  timestamp: Date;
}

@Component({
  selector: 'app-chatbot',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chatbot.component.html',
  styleUrl: './chatbot.component.scss',
})
export class ChatbotComponent implements OnInit, AfterViewChecked {
  private readonly chatbotService = inject(ChatbotService);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);

  @ViewChild('chatMessagesContainer') private chatContainer!: ElementRef<HTMLDivElement>;

  parentPhone = '+51999999999'; // Teléfono del apoderado
  messageText = '';
  attachedDocumentUrl = '';
  attachedFileName = '';
  attachedFileType: 'image' | 'pdf' | 'other' = 'other';

  chatHistory: ChatMessage[] = [
    {
      id: 'init-1',
      sender: 'bot',
      text: '👋 ¡Hola! Bienvenido al *Asistente Virtual EduAsistencia* para Padres y Apoderados.',
      timestamp: new Date(),
    },
    {
      id: 'init-2',
      sender: 'bot',
      text: 'Estoy configurado para ayudarte a consultar asistencias, justificar inasistencias médicas y revisar el estado de aprobación de tus solicitudes en tiempo real.',
      timestamp: new Date(),
    }
  ];

  isTyping = false;
  isSending = false;
  activeQuickReplies: string[] = ['📋 Ver Asistencias', '📝 Justificar Inasistencia', '📌 Estado de Solicitudes'];
  private shouldScrollToBottom = false;

  // Control responsive móvil de panel lateral
  showMobileConfig = false;

  ngOnInit() {
    const currentUser = this.authService.currentUser();
    if (currentUser) {
      if ((currentUser as any).phone) {
        this.parentPhone = (currentUser as any).phone;
      }
    }
  }

  ngAfterViewChecked() {
    if (this.shouldScrollToBottom) {
      this.scrollToBottom();
      this.shouldScrollToBottom = false;
    }
  }

  toggleMobileConfig() {
    this.showMobileConfig = !this.showMobileConfig;
  }

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.attachedFileName = file.name;
      const lower = file.name.toLowerCase();
      if (file.type.startsWith('image/') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')) {
        this.attachedFileType = 'image';
      } else if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        this.attachedFileType = 'pdf';
      } else {
        this.attachedFileType = 'other';
      }

      const reader = new FileReader();
      reader.onload = (e: any) => {
        this.attachedDocumentUrl = e.target.result;
        this.cdr.detectChanges();
      };
      reader.readAsDataURL(file);
    }
  }

  removeAttachment() {
    this.attachedFileName = '';
    this.attachedDocumentUrl = '';
    this.attachedFileType = 'other';
    this.cdr.detectChanges();
  }

  onSendMessage() {
    if ((!this.messageText.trim() && !this.attachedDocumentUrl) || this.isSending || this.isTyping) return;

    const userText = this.messageText.trim() || 'Envío de documento de justificación';
    const docUrl = this.attachedDocumentUrl || undefined;
    const docName = this.attachedFileName;
    const docType = this.attachedFileType;

    // Limpiar input y adjunto
    this.messageText = '';
    this.attachedDocumentUrl = '';
    this.attachedFileName = '';
    this.attachedFileType = 'other';

    // Desactivar chips de respuesta rápida inmediatamente tras interacción
    this.activeQuickReplies = [];

    // 1. Agregar mensaje del padre a la conversación
    this.chatHistory.push({
      id: 'msg-' + Date.now(),
      sender: 'parent',
      text: userText,
      documentUrl: docUrl,
      fileName: docName,
      fileType: docType,
      timestamp: new Date(),
    });

    this.isSending = true;
    this.shouldScrollToBottom = true;
    this.cdr.detectChanges();

    // 2. Iniciar simulación de indicador de escritura (Typing Indicator)
    this.isTyping = true;
    this.shouldScrollToBottom = true;
    this.cdr.detectChanges();

    // 3. Enviar al backend
    this.chatbotService.sendMessageSimulate(this.parentPhone, userText, docUrl, docName).subscribe({
      next: (res) => {
        this.isSending = false;
        // Parsear burbujas múltiples
        const bubbles: string[] = res.bubbles && res.bubbles.length > 0
          ? res.bubbles
          : (res.reply ? res.reply.split('\n\n') : ['Respuesta recibida']);
        const quickReplies: string[] = res.quickReplies || [];

        // Reproducir ráfaga de mensajes con typing indicator entre cada uno
        this.playBubblesBurst(bubbles, quickReplies);
      },
      error: (err) => {
        this.isSending = false;
        this.isTyping = false;
        this.chatHistory.push({
          id: 'err-' + Date.now(),
          sender: 'bot',
          text: '⚠️ Disculpa, hubo un inconveniente al conectar con el asistente: ' + (err?.error?.message || 'Servidor no disponible'),
          timestamp: new Date(),
        });
        this.activeQuickReplies = ['📋 Ver Asistencias', '📝 Justificar Inasistencia', '📌 Estado de Solicitudes'];
        this.shouldScrollToBottom = true;
        this.cdr.detectChanges();
      },
    });
  }

  // Reproducción por ráfagas consecutivas con efecto "Escribiendo..." de 1.5 a 1.8 segundos
  private async playBubblesBurst(bubbles: string[], quickReplies: string[]) {
    for (let i = 0; i < bubbles.length; i++) {
      // Activar typing indicator
      this.isTyping = true;
      this.shouldScrollToBottom = true;
      this.cdr.detectChanges();

      // Duración de escritura realista (1.5s para la primera burbuja, 1.2s para consecutivas)
      const delay = i === 0 ? 1500 : 1200;
      await new Promise((resolve) => setTimeout(resolve, delay));

      // Desactivar typing indicator y mostrar la burbuja
      this.isTyping = false;
      this.chatHistory.push({
        id: `bot-${Date.now()}-${i}`,
        sender: 'bot',
        text: bubbles[i],
        timestamp: new Date(),
      });
      this.shouldScrollToBottom = true;
      this.cdr.detectChanges();
    }

    // Activar chips sugeridos al terminar todas las burbujas
    this.activeQuickReplies = quickReplies;
    this.shouldScrollToBottom = true;
    this.cdr.detectChanges();
  }

  onSelectQuickReply(replyText: string) {
    if (this.isSending || this.isTyping) return;
    this.messageText = replyText;
    this.onSendMessage();
  }

  scrollToBottom() {
    try {
      if (this.chatContainer?.nativeElement) {
        this.chatContainer.nativeElement.scrollTo({
          top: this.chatContainer.nativeElement.scrollHeight,
          behavior: 'smooth'
        });
      }
    } catch (_) {}
  }

  openDocument(docUrl?: string) {
    if (!docUrl) return;
    try {
      if (docUrl.startsWith('data:')) {
        const parts = docUrl.split(',');
        const mimeMatch = parts[0].match(/:(.*?);/);
        const mimeType = mimeMatch ? mimeMatch[1] : (docUrl.includes('image') ? 'image/png' : 'application/pdf');
        const b64Data = parts[1] || '';
        const byteCharacters = atob(b64Data);
        const byteNumbers = new Uint8Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const blob = new Blob([byteNumbers], { type: mimeType });
        const blobUrl = URL.createObjectURL(blob);
        window.open(blobUrl, '_blank');
      } else {
        window.open(docUrl, '_blank');
      }
    } catch (e) {
      console.error('Error al abrir documento:', e);
      window.open(docUrl, '_blank');
    }
  }
}
