"""Strict treatment schema. No source, timing, audio or performance edits."""
import copy
import math

SCALARS = {"direction":(-1,1),"intensity":(0,1.5),"speed":(.25,2),
    "travel_px":(0,160),"vertical_px":(-100,100),"push":(-.08,.15),
    "base_scale":(1,1.6),"settle_at":(.5,1),"environment_overscan":(.04,.6)}
GROUPS = {"layer_displacement":{"far":(0,.5),"middle":(0,1),"foreground":(.25,1.5),"actor":(-.25,.25)},
    "focus":{"far_blur_px":(0,15),"middle_blur_px":(0,10),"foreground_blur_px":(0,8)},
    "lighting":{"background_ev":(-1.5,.5),"actor_ev":(-.1,.15),"vignette":(0,.3)}}


def number(value, bounds):
    if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value):
        raise ValueError("Controls require finite numerical values")
    if not bounds[0]<=value<=bounds[1]:
        raise ValueError(f"Control outside permitted range {bounds}")
    return value


def validate(cfg, frames):
    if not isinstance(cfg,dict):
        raise ValueError("A treatment object is required")
    allowed = set(SCALARS)|set(GROUPS)|{"mode","acceleration","anchor","composition_px","emotional_cues","foreground_over_actor"}
    if set(cfg)-allowed:
        raise ValueError("Protected or unknown treatment fields")
    out = copy.deepcopy(cfg)
    required=set(SCALARS)-{'settle_at','environment_overscan'}
    if not required.issubset(out):raise ValueError('Incomplete treatment controls')
    if out.get("mode") not in ["control","push","layered"]:
        raise ValueError("Unsupported treatment mode")
    if out.get("acceleration") not in ["linear","smoothstep","smootherstep"]:
        raise ValueError("Unsupported acceleration")
    for key,bounds in SCALARS.items():
        if key in out: number(out[key],bounds)
    if out.get("direction") not in [-1,1]:
        raise ValueError("Direction must be left or right")
    for key,fields in GROUPS.items():
        if not isinstance(out.get(key),dict) or set(out[key]) != set(fields):
            raise ValueError(f"Incomplete {key} controls")
        for field,bounds in fields.items(): number(out[key][field],bounds)
    for key,bounds in [("anchor",(.1,.9)),("composition_px",(-100,100))]:
        if not isinstance(out.get(key),list) or len(out[key])!=2: raise ValueError("Invalid composition")
        for value in out[key]:number(value,bounds)
    if "foreground_over_actor" in out and not isinstance(out["foreground_over_actor"],bool):
        raise ValueError("Invalid foreground order")
    cues = out.get("emotional_cues",[])
    if not isinstance(cues,list) or len(cues)>32:raise ValueError("At most 32 cues")
    for cue in cues:
        if set(cue)-{"frame","transition_frames","parameters"}:raise ValueError("Invalid cue field")
        if type(cue.get("frame")) is not int or not 0<=cue["frame"]<frames:raise ValueError("Cue must name an included source frame")
        transition=cue.get("transition_frames",0)
        if type(transition) is not int or not 0<=transition<=frames:raise ValueError("Invalid cue transition")
        parameters=cue.get("parameters",{})
        if not isinstance(parameters,dict) or len(parameters)>12:raise ValueError("Invalid cue parameters")
        for key,value in parameters.items():
            parts=key.split(".")
            if len(parts)==1 and key in ["push","travel_px","vertical_px","intensity"]:
                bounds=SCALARS[key]
            elif len(parts)==2 and parts[0] in GROUPS and parts[1] in GROUPS[parts[0]]:
                bounds=GROUPS[parts[0]][parts[1]]
            else:raise ValueError("Cue cannot edit performance, audio or timing")
            number(value,bounds)
    return out


def validate_ui(ui,frames):
    if not isinstance(ui,dict) or set(ui)-{'config','preset','auto','cues'}:raise ValueError('Invalid project controls')
    validate(ui.get('config'),frames)
    if not isinstance(ui.get('preset'),str) or len(ui['preset'])>100 or type(ui.get('auto')) is not bool:raise ValueError('Invalid preset or automatic timing')
    if not isinstance(ui.get('cues'),list) or len(ui['cues'])>32:raise ValueError('At most 32 cue markers')
    ids=set()
    for cue in ui['cues']:
        if not isinstance(cue,dict) or set(cue)-{'id','name','frame','transition_frames','action','origin','evidence','enabled'}:raise ValueError('Invalid cue marker')
        if not isinstance(cue.get('id'),str) or not 1<=len(cue['id'])<=100 or cue['id'] in ids:raise ValueError('Cue identities must be unique')
        ids.add(cue['id'])
        if not isinstance(cue.get('name'),str) or len(cue['name'])>80:raise ValueError('Invalid cue name')
        if type(cue.get('frame')) is not int or not 0<=cue['frame']<frames:raise ValueError('Invalid cue source frame')
        if type(cue.get('transition_frames')) is not int or not 0<=cue['transition_frames']<=frames:raise ValueError('Invalid cue transition')
        if cue.get('action') not in ['isolate','approach','settle'] or cue.get('origin') not in ['automatic','manual']:raise ValueError('Invalid cue action')
        if 'evidence' in cue and (not isinstance(cue['evidence'],str) or len(cue['evidence'])>300):raise ValueError('Invalid cue evidence')
        if 'enabled' in cue and type(cue['enabled']) is not bool:raise ValueError('Invalid cue enabled state')
    return copy.deepcopy(ui)


def protect_frame(cfg,width,height):
    """Supply real source margins for pullbacks/reframing; never mirror the actor.

    All poses are rigid. Conservative endpoint bounds also cover interpolated
    cue values. No performance pixel, clock or soundtrack is edited here.
    """
    cfg=copy.deepcopy(cfg)
    strength=max([cfg['intensity']]+[c.get('parameters',{}).get('intensity',0) for c in cfg.get('emotional_cues',[])])
    push=min([cfg['push']]+[c.get('parameters',{}).get('push',cfg['push']) for c in cfg.get('emotional_cues',[])])
    travel=max([cfg['travel_px']]+[c.get('parameters',{}).get('travel_px',0) for c in cfg.get('emotional_cues',[])])
    dx=abs(cfg['composition_px'][0])+travel*abs(cfg['layer_displacement']['actor'])
    dy=abs(cfg['composition_px'][1])+abs(cfg['vertical_px'])
    ax,ay=cfg['anchor']
    margin=max(dx*strength/(min(ax,1-ax)*width),dy*strength/(min(ay,1-ay)*height))
    cfg['base_scale']=max(cfg.get('base_scale',1),1,1+margin-push*strength)
    far=cfg['layer_displacement']['far']
    far_margin=max((abs(cfg['composition_px'][0])+travel*far)*strength/(min(ax,1-ax)*width),dy*strength*.2/(min(ay,1-ay)*height))
    cfg['environment_overscan']=max(cfg.get('environment_overscan',.04),far_margin-.55*(cfg['base_scale']-1+push*strength)+.005)
    if cfg['base_scale']>1.6 or cfg['environment_overscan']>.6:
        raise ValueError('This composition needs more source margin; reduce travel or reframing')
    return cfg
