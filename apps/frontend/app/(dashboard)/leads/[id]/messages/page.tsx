'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Message, Tone } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { Copy, Send } from 'lucide-react';

const TONES = Object.values(Tone);

export default function MessagesPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tone, setTone] = useState<Tone>(Tone.PROFESSIONAL);

  const { data: message } = useQuery({
    queryKey: ['latest-message', id],
    queryFn: async (): Promise<Message | null> => {
      const { data } = await api.get('/messages', { params: { leadId: id } }).catch(() => ({ data: null }));
      return data;
    },
    enabled: !!id,
  });

  const { mutate: generateMessage, isPending: generating } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/messages/generate', { leadId: id, tone });
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Message generation queued', description: 'Your personalized messages are being generated' });
      queryClient.invalidateQueries({ queryKey: ['latest-message', id] });
    },
    onError: () => toast({ title: 'Error', description: 'Failed to generate messages', variant: 'destructive' }),
  });

  const { mutate: sendEmail, isPending: sending } = useMutation({
    mutationFn: async () => {
      const { data } = await api.post('/outreach/send', { leadId: id, messageId: message?.id });
      return data;
    },
    onSuccess: () => toast({ title: 'Email sent', description: 'Your outreach email has been sent' }),
    onError: () => toast({ title: 'Error', description: 'Failed to send email', variant: 'destructive' }),
  });

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: 'Copied to clipboard' });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Message Generator</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Generate Personalized Messages</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-3">
          <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Select tone" />
            </SelectTrigger>
            <SelectContent>
              {TONES.map((t) => (
                <SelectItem key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => generateMessage()} disabled={generating}>
            {generating ? 'Generating...' : 'Generate Messages'}
          </Button>
        </CardContent>
      </Card>

      {message && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Generated Messages — {message.tone}</CardTitle>
            <Button
              onClick={() => sendEmail()}
              disabled={sending}
              size="sm"
            >
              <Send className="h-4 w-4 mr-2" />
              {sending ? 'Sending...' : 'Send First Email'}
            </Button>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="first">
              <TabsList className="mb-4">
                <TabsTrigger value="first">First Email</TabsTrigger>
                <TabsTrigger value="followup1">Follow-up 1</TabsTrigger>
                <TabsTrigger value="followup2">Follow-up 2</TabsTrigger>
                <TabsTrigger value="final">Final</TabsTrigger>
              </TabsList>

              {[
                { value: 'first', label: 'First Email', content: message.firstMessage },
                { value: 'followup1', label: 'Follow-up 1', content: message.followUp1 },
                { value: 'followup2', label: 'Follow-up 2', content: message.followUp2 },
                { value: 'final', label: 'Final', content: message.finalFollowUp },
              ].map(({ value, content }) => (
                <TabsContent key={value} value={value}>
                  <div className="space-y-2">
                    {value === 'first' && (
                      <div className="text-sm font-medium text-muted-foreground mb-2">
                        Subject: {message.subject}
                      </div>
                    )}
                    <div className="relative">
                      <Textarea
                        readOnly
                        value={content}
                        className="min-h-[200px] font-mono text-sm"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="absolute top-2 right-2"
                        onClick={() => copyToClipboard(content)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </TabsContent>
              ))}
            </Tabs>
          </CardContent>
        </Card>
      )}

      {!message && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground">No messages generated yet. Select a tone and click Generate Messages.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
