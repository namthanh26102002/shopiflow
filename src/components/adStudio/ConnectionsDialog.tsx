// Connect Kling AI to Ad Studio: with Kling's API keys (frames and clips are
// generated right in the app) or with a remote MCP server (Claude calls its
// tools in the conversation).
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Plug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAdStudioConnections } from '@/hooks/useAdStudioConnections';
import { trKnown, useT } from '@/i18n';
import { cn } from '@/lib/utils';
import {
  IMAGE_MODELS,
  MCP_PRESETS,
  VIDEO_MODELS,
  disconnect,
  saveKling,
  saveMcp,
  type KlingRegion,
} from '@/lib/adStudio/kling';

const OTHER = '__other__';

/** A dropdown of known models, with "Other…" for any name Kling adds later. */
export const ModelPicker: React.FC<{ id: string; label: string; options: string[]; value: string; onChange: (v: string) => void }> = ({
  id, label, options, value, onChange,
}) => {
  const t = useT();
  const custom = !options.includes(value);
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Select value={custom ? OTHER : value} onValueChange={(v) => onChange(v === OTHER ? '' : v)}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
          <SelectItem value={OTHER}>{t('Other…')}</SelectItem>
        </SelectContent>
      </Select>
      {custom && (
        <Input value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder="kling-v…" aria-label={label} />
      )}
    </div>
  );
};

const KlingTab: React.FC = () => {
  const t = useT();
  const { status, reload } = useAdStudioConnections();
  const kling = status?.kling.connected ? status.kling : null;
  const [accessKey, setAccessKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [region, setRegion] = useState<KlingRegion>('global');
  const [videoModel, setVideoModel] = useState(VIDEO_MODELS[0]);
  const [imageModel, setImageModel] = useState(IMAGE_MODELS[0]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!kling) return;
    setRegion(kling.region);
    setVideoModel(kling.videoModel);
    setImageModel(kling.imageModel);
  }, [kling?.region, kling?.videoModel, kling?.imageModel]); // eslint-disable-line react-hooks/exhaustive-deps

  const canSave = (kling || (accessKey.trim() && secretKey.trim())) && videoModel && imageModel;

  const save = async () => {
    setBusy(true);
    try {
      await saveKling({ accessKey: accessKey.trim() || undefined, secretKey: secretKey.trim() || undefined, region, videoModel, imageModel });
      setAccessKey('');
      setSecretKey('');
      await reload();
      toast.success(t('Kling is connected'));
    } catch (err) {
      toast.error(trKnown(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await disconnect('kling');
      await reload();
    } catch (err) {
      toast.error(trKnown(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {t('Generate start frames and clips with your own Kling account, right next to the prompts. Create an API key (Access Key + Secret Key) in the Kling AI developer console. Kling bills your account.')}
      </p>
      {kling && (
        <p className="flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1.5 text-xs text-foreground">
          <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
          {t('Connected with Access Key {hint}', { hint: kling.accessKeyHint })}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="kling-ak" className="text-xs">{t('Access Key')}</Label>
          <Input id="kling-ak" value={accessKey} onChange={(e) => setAccessKey(e.target.value)} placeholder={kling ? t('Saved: leave blank to keep') : ''} autoComplete="off" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="kling-sk" className="text-xs">{t('Secret Key')}</Label>
          <Input id="kling-sk" type="password" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder={kling ? t('Saved: leave blank to keep') : ''} autoComplete="new-password" />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="kling-region" className="text-xs">{t('Account region')}</Label>
        <Select value={region} onValueChange={(v) => setRegion(v as KlingRegion)}>
          <SelectTrigger id="kling-region"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="global">{t('Global')}</SelectItem>
            <SelectItem value="china">{t('China mainland')}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ModelPicker id="kling-video-model" label={t('Video model')} options={VIDEO_MODELS} value={videoModel} onChange={setVideoModel} />
        <ModelPicker id="kling-image-model" label={t('Image model')} options={IMAGE_MODELS} value={imageModel} onChange={setImageModel} />
      </div>
      <div className="flex justify-between gap-2 pt-1">
        {kling ? <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={remove}>{t('Disconnect')}</Button> : <span />}
        <Button size="sm" disabled={busy || !canSave} onClick={save}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          {kling ? t('Save') : t('Connect Kling')}
        </Button>
      </div>
    </div>
  );
};

const McpTab: React.FC = () => {
  const t = useT();
  const { status, reload } = useAdStudioConnections();
  const mcp = status?.mcp.connected ? status.mcp : null;
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mcp) return;
    setUrl(mcp.url);
    setEnabled(mcp.enabled);
  }, [mcp?.url, mcp?.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const preset = MCP_PRESETS.find((p) => p.url === url)?.id ?? OTHER;

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await fn();
      setToken('');
      await reload();
      if (success) toast.success(success);
    } catch (err) {
      toast.error(trKnown(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {t('Connect a remote MCP server with Kling tools, and Claude can generate images and videos itself when you ask it in the chat. Only remote (https) servers work; local npx servers do not.')}
      </p>
      <div className="space-y-1">
        <Label htmlFor="mcp-preset" className="text-xs">{t('Server')}</Label>
        <Select value={preset} onValueChange={(v) => setUrl(MCP_PRESETS.find((p) => p.id === v)?.url ?? '')}>
          <SelectTrigger id="mcp-preset"><SelectValue /></SelectTrigger>
          <SelectContent>
            {MCP_PRESETS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
            <SelectItem value={OTHER}>{t('Another server…')}</SelectItem>
          </SelectContent>
        </Select>
        {preset !== OTHER && (
          <p className="text-[11px] text-muted-foreground">{t('A third-party service with its own account and pricing. Get its access token from that service.')}</p>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor="mcp-url" className="text-xs">{t('Server URL')}</Label>
        <Input id="mcp-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/mcp" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="mcp-token" className="text-xs">{t('Access token (optional)')}</Label>
        <Input
          id="mcp-token"
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={mcp?.hasToken ? t('Saved: leave blank to keep') : t('Sent as a Bearer token')}
          autoComplete="new-password"
        />
      </div>
      <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
        <span className="text-xs">
          <span className="block font-medium text-foreground">{t('Let Claude use these tools in the chat')}</span>
          <span className="block text-muted-foreground">{t('Turn off to keep the connection without using it.')}</span>
        </span>
        <Switch
          checked={enabled}
          onCheckedChange={(v) => {
            setEnabled(v);
            if (mcp) void run(() => saveMcp({ url: mcp.url, enabled: v }));
          }}
          aria-label={t('Let Claude use these tools in the chat')}
        />
      </label>
      <div className="flex justify-between gap-2 pt-1">
        {mcp ? <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => run(() => disconnect('mcp'))}>{t('Disconnect')}</Button> : <span />}
        <Button size="sm" disabled={busy || !url.trim()} onClick={() => run(() => saveMcp({ url: url.trim(), token: token.trim() || undefined, enabled }), t('MCP server saved'))}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          {mcp ? t('Save') : t('Connect server')}
        </Button>
      </div>
    </div>
  );
};

export const ConnectionsDialog: React.FC<{ open?: boolean; onOpenChange?: (open: boolean) => void; tab?: 'kling' | 'mcp' }> = ({
  open, onOpenChange, tab = 'kling',
}) => {
  const t = useT();
  const { klingConnected, mcpEnabled } = useAdStudioConnections();
  const connected = klingConnected || mcpEnabled;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" title={t('Connections')}>
          <span className="relative sm:mr-1.5">
            <Plug className="h-3.5 w-3.5" />
            <span className={cn('absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full', connected ? 'bg-success' : 'bg-muted-foreground/40')} />
          </span>
          <span className="hidden sm:inline">{t('Connections')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Connect Kling AI')}</DialogTitle>
          <DialogDescription>{t('Use your API key to generate in the app, or an MCP server so Claude can generate for you.')}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={tab}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="kling">{t('API key')}</TabsTrigger>
            <TabsTrigger value="mcp">{t('MCP server')}</TabsTrigger>
          </TabsList>
          <TabsContent value="kling"><KlingTab /></TabsContent>
          <TabsContent value="mcp"><McpTab /></TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
