'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lead, LeadSource } from '@seoprospect/shared';
import { useCreateLead, useUpdateLead } from '@/hooks/useLeads';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';

const leadSchema = z.object({
  companyName: z.string().min(1, 'Company name is required'),
  website: z.string().url('Must be a valid URL'),
  niche: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

type LeadFormData = z.infer<typeof leadSchema>;

interface LeadFormProps {
  lead?: Lead;
  onSuccess: () => void;
}

export function LeadForm({ lead, onSuccess }: LeadFormProps) {
  const { toast } = useToast();
  const { mutate: createLead, isPending: creating } = useCreateLead();
  const { mutate: updateLead, isPending: updating } = useUpdateLead();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LeadFormData>({
    resolver: zodResolver(leadSchema),
    defaultValues: lead
      ? {
          companyName: lead.companyName,
          website: lead.website,
          niche: lead.niche ?? '',
          city: lead.city ?? '',
          country: lead.country ?? '',
          contactName: lead.contactName ?? '',
          contactEmail: lead.contactEmail ?? '',
          phone: lead.phone ?? '',
          notes: lead.notes ?? '',
        }
      : {},
  });

  const onSubmit = (data: LeadFormData) => {
    const payload = {
      ...data,
      niche: data.niche || undefined,
      city: data.city || undefined,
      country: data.country || undefined,
      contactName: data.contactName || undefined,
      contactEmail: data.contactEmail || undefined,
      phone: data.phone || undefined,
      notes: data.notes || undefined,
    };

    if (lead) {
      updateLead(
        { id: lead.id, dto: payload },
        {
          onSuccess: () => { toast({ title: 'Lead updated' }); onSuccess(); },
          onError: () => toast({ title: 'Error', description: 'Failed to update lead', variant: 'destructive' }),
        },
      );
    } else {
      createLead(
        { ...payload, source: LeadSource.MANUAL },
        {
          onSuccess: () => { toast({ title: 'Lead created' }); onSuccess(); },
          onError: () => toast({ title: 'Error', description: 'Failed to create lead', variant: 'destructive' }),
        },
      );
    }
  };

  const isPending = creating || updating;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Company name *</Label>
          <Input {...register('companyName')} placeholder="Acme Corp" />
          {errors.companyName && <p className="text-xs text-destructive">{errors.companyName.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Website *</Label>
          <Input {...register('website')} placeholder="https://example.com" />
          {errors.website && <p className="text-xs text-destructive">{errors.website.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Niche</Label>
          <Input {...register('niche')} placeholder="e.g. SaaS, eCommerce" />
        </div>
        <div className="space-y-1">
          <Label>Country</Label>
          <Input {...register('country')} placeholder="e.g. USA" />
        </div>
        <div className="space-y-1">
          <Label>Contact name</Label>
          <Input {...register('contactName')} placeholder="Jane Smith" />
        </div>
        <div className="space-y-1">
          <Label>Contact email</Label>
          <Input {...register('contactEmail')} placeholder="jane@acme.com" />
          {errors.contactEmail && <p className="text-xs text-destructive">{errors.contactEmail.message}</p>}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Notes</Label>
        <Textarea {...register('notes')} placeholder="Any relevant notes..." rows={3} />
      </div>
      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? 'Saving...' : lead ? 'Update Lead' : 'Create Lead'}
      </Button>
    </form>
  );
}
