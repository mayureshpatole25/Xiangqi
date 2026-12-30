// SDL is responsible for the screen, input, local data and transport.
// The portable rules, lesson and computer code run unchanged in QuickJS.
#include <SDL.h>
#include "quickjs.h"
#include "network.h"
#include "engine.h"
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <errno.h>
#include <sys/stat.h>

static SDL_Renderer *screen;
static SDL_Texture *atlas;
static SDL_AudioDeviceID device;
static int16_t *pcm;
static int testing;
static double simulated;
static const char *savePath="game.json";
enum { saveLimit = 8 * 1024 * 1024 };
static int saveBlocked;

#define NATIVE(f) static JSValue f(JSContext *ctx,JSValueConst self,int argc,JSValueConst *argv)
#define NUM(i) ((int32_t)JS_VALUE_GET_INT(argv[(i)]))
#define COLOR(c) ((c)>>16)&255, ((c)>>8)&255, (c)&255
NATIVE(sprite) {
    if (argc!=10) return JS_UNDEFINED;
    SDL_Rect src={NUM(0),NUM(1),NUM(2),NUM(3)},dst={NUM(4),NUM(5),NUM(6),NUM(7)};
    SDL_SetTextureColorMod(atlas,COLOR(NUM(8)));
    SDL_SetTextureAlphaMod(atlas,NUM(9));
    SDL_RenderCopy(screen,atlas,&src,&dst);
    return JS_UNDEFINED;
}
NATIVE(rectangle) {
    if(argc!=6) return JS_UNDEFINED;
    SDL_Rect r={NUM(0),NUM(1),NUM(2),NUM(3)};
    SDL_SetRenderDrawColor(screen,COLOR(NUM(4)),NUM(5));
    SDL_RenderFillRect(screen,&r);
    return JS_UNDEFINED;
}
NATIVE(now) {
    return JS_NewFloat64(ctx, SDL_GetPerformanceCounter()*1000./SDL_GetPerformanceFrequency());
}

enum {frames=8160, voices=5};
static struct { int offset,left; } playing[voices];
static void mix(void *unused,Uint8 *stream,int bytes) {
    memset(stream,0,bytes);
    for(int i=0;i<voices;i++){
        int n=SDL_min(bytes/2,playing[i].left);
        if(n) SDL_MixAudioFormat(stream,(Uint8*)&pcm[playing[i].offset],AUDIO_S16SYS,n*2,SDL_MIX_MAXVOLUME);
        playing[i].offset+=n; playing[i].left-=n;
    }
}
static void openSound(void) {
    size_t size=0;
    pcm=SDL_LoadFile("sounds.pcm",&size);
    if(!pcm||size!=24*frames*2||SDL_InitSubSystem(SDL_INIT_AUDIO)) return;
    SDL_AudioSpec format={0};
    format.freq=24000;format.format=AUDIO_S16SYS;format.channels=1;
    format.samples=512;format.callback=mix;
    device=SDL_OpenAudioDevice(NULL,0,&format,NULL,0);
    if(device) SDL_PauseAudioDevice(device,0);
}
NATIVE(sound) {
    int index=NUM(0);
    if(device && index>=0 && index<24){
        static int slot;
        SDL_LockAudioDevice(device);
        playing[slot].offset=frames*index;playing[slot].left=frames;
        slot=(slot+1)%voices;
        SDL_UnlockAudioDevice(device);
    }
    return JS_UNDEFINED;
}

// Only a missing save means a new game. A read failure must never turn into
// permission to replace an existing profile with a new, empty one.
static JSValue readGame(JSContext *ctx) {
    if(!savePath) return JS_NULL;
    struct stat info;
    if(lstat(savePath,&info)) {
        saveBlocked=errno!=ENOENT;
        return JS_NULL;
    }
    saveBlocked=1;
    if(!S_ISREG(info.st_mode)||info.st_size<=0||info.st_size>saveLimit) return JS_NULL;
    size_t len=0;
    char *data=SDL_LoadFile(savePath,&len);
    JSValue result=JS_NULL;
    if(data&&len==(size_t)info.st_size) {
        result=JS_NewStringLen(ctx,data,len);
        saveBlocked=JS_IsException(result);
    }
    SDL_free(data);
    return result;
}
NATIVE(save) {
    if(testing && !getenv("XIANGQI_TEST_SAVE")) return JS_TRUE;
    if(saveBlocked) return JS_FALSE;
    size_t len;
    const char *str=JS_ToCStringLen(ctx,&len,argv[0]);
    if(!str) return JS_EXCEPTION;
    char tmp[1024];
    if(len>saveLimit||snprintf(tmp,sizeof tmp,"%s.tmp",savePath)>=(int)sizeof tmp){
        JS_FreeCString(ctx,str);
        return JS_FALSE;
    }
    FILE *f=fopen(tmp,"wb");
    int ok=0;
    if(f) {
        ok=fwrite(str,1,len,f)==len && !fflush(f) && !fsync(fileno(f));
        if(fclose(f)!=0) ok=0;
        if(ok) ok=rename(tmp,savePath)==0;
    }
    JS_FreeCString(ctx,str);
    return JS_NewBool(ctx,ok);
}
NATIVE(search) {
    size_t n=0;
    const char *s=JS_ToCStringLen(ctx,&n,argv[0]);
    int code=(s&&n==90&&strspn(s,"rheakcpRHEAKCP.")==90)?cpuChoice(s,NUM(1)):-1;
    JS_FreeCString(ctx,s);
    return JS_NewInt32(ctx,code);
}
NATIVE(identity) {
    const char *id=netId();
    return id?JS_NewString(ctx,id):JS_NULL;
}
NATIVE(request) {
    const char *a=JS_ToCString(ctx,argv[0]),*b=JS_ToCString(ctx,argv[1]),*id=JS_ToCString(ctx,argv[2]);
    int sent=netStart(a,b,id);
    JS_FreeCString(ctx,a);JS_FreeCString(ctx,b);JS_FreeCString(ctx,id);
    return JS_NewBool(ctx,sent);
}
NATIVE(poll) {
    const char *r=netPoll();
    return r?JS_NewString(ctx,r):JS_NULL;
}

static int report(JSContext *ctx) {
    JSValue err=JS_GetException(ctx), stack=JS_GetPropertyStr(ctx,err,"stack");
    const char *msg=JS_ToCString(ctx,err),*lines=JS_ToCString(ctx,stack);
    fprintf(stderr,"Xiangqi: %s\n%s\n",msg,lines);
    JS_FreeCString(ctx,msg);JS_FreeCString(ctx,lines);
    JS_FreeValue(ctx,stack);JS_FreeValue(ctx,err);
    return -2;
}
static int runJS(JSContext *ctx, JSValueConst fn,const char *key){
    JSValue args[]={JS_NewString(ctx,key),JS_NewFloat64(ctx,testing?simulated:SDL_GetTicks())};
    JSValue ret=JS_Call(ctx,fn,JS_UNDEFINED,2,args);
    JS_FreeValue(ctx,args[0]);JS_FreeValue(ctx,args[1]);
    if(JS_IsException(ret))return report(ctx);
    int delay=0;
    JS_ToInt32(ctx,&delay,ret);
    JS_FreeValue(ctx,ret);
    return delay;
}

static const char *button(int b) {
    switch(b){
    case SDL_CONTROLLER_BUTTON_DPAD_LEFT:return "left";
    case SDL_CONTROLLER_BUTTON_DPAD_RIGHT:return "right";
    case SDL_CONTROLLER_BUTTON_DPAD_UP:return "up";
    case SDL_CONTROLLER_BUTTON_DPAD_DOWN:return "down";
    case SDL_CONTROLLER_BUTTON_LEFTSHOULDER:return "undo";
    case SDL_CONTROLLER_BUTTON_RIGHTSHOULDER:return "redo";
    case SDL_CONTROLLER_BUTTON_START:case SDL_CONTROLLER_BUTTON_GUIDE:return "menu";
    case SDL_CONTROLLER_BUTTON_BACK:return "select";
    // The Modern layout maps physical B to the SDL primary action.
    case SDL_CONTROLLER_BUTTON_A:return "ok";
    case SDL_CONTROLLER_BUTTON_B:return "back";
    case SDL_CONTROLLER_BUTTON_X:case SDL_CONTROLLER_BUTTON_Y:return "tip";
    default:return "";
    }
}
static const char *keyboard(int k) {
    switch(k){
    case SDLK_LEFT:return "left";case SDLK_RIGHT:return "right";
    case SDLK_UP:return "up";case SDLK_DOWN:return "down";
    case SDLK_RETURN:case SDLK_SPACE:return "ok";case SDLK_ESCAPE:return "back";
    case SDLK_z:return "undo";case SDLK_y:return "redo";
    case SDLK_TAB:return "select";case SDLK_x:return "tip";
    case SDLK_m:case SDLK_MENU:return "menu";default:return "";
    }
}
static int direction(const char *s){
    return !strcmp(s,"left")||!strcmp(s,"right")||!strcmp(s,"up")||!strcmp(s,"down");
}
static int loop(JSContext *ctx,JSValueConst frame){
    const char *held="",*key="";
    Uint32 repeat=0;
    int state[SDL_CONTROLLER_AXIS_MAX]={0};
    for(;;){
        int delay=runJS(ctx,frame,key);
        if(delay<0)return delay==-1?0:1;
        SDL_RenderPresent(screen);
        key="";
        for(;;){
            SDL_Event e;
            int wait=delay;
            if(*held)wait=SDL_min(wait,SDL_max(0,(Sint32)(repeat-SDL_GetTicks())));
            Uint32 start=SDL_GetTicks();
            if(!SDL_WaitEventTimeout(&e,wait)){
                if(*held && (Sint32)(SDL_GetTicks()-repeat)>=0){key=held;repeat=SDL_GetTicks()+106;}
                break;
            }
            delay=SDL_max(0,delay-(int)(SDL_GetTicks()-start));
            int up=0;
            switch(e.type){
            case SDL_QUIT:return 0;
            case SDL_WINDOWEVENT:if(e.window.event==SDL_WINDOWEVENT_FOCUS_LOST)held="";break;
            case SDL_JOYDEVICEADDED:{
                int n=e.jdevice.which;
                const char *name=SDL_JoystickNameForIndex(n);
                if(name&&!strcmp(name,"muOS-Input-Source"))continue;
                if(SDL_IsGameController(n)) SDL_GameControllerOpen(n);
                else SDL_JoystickOpen(n);
                break;}
            case SDL_JOYDEVICEREMOVED:{
                held="";memset(state,0,sizeof state);
                SDL_GameController *pad=SDL_GameControllerFromInstanceID(e.jdevice.which);
                SDL_Joystick *joy=SDL_JoystickFromInstanceID(e.jdevice.which);
                if(pad)SDL_GameControllerClose(pad);else if(joy)SDL_JoystickClose(joy);
                break;}
            case SDL_KEYDOWN:case SDL_KEYUP:
                if(!e.key.repeat){key=keyboard(e.key.keysym.sym);up=e.type==SDL_KEYUP;} break;
            case SDL_CONTROLLERBUTTONDOWN:case SDL_CONTROLLERBUTTONUP:
                key=button(e.cbutton.button);up=e.type==SDL_CONTROLLERBUTTONUP;break;
            case SDL_JOYBUTTONDOWN:case SDL_JOYBUTTONUP:
                if(!SDL_GameControllerFromInstanceID(e.jbutton.which)){
                    const char *name=SDL_JoystickName(SDL_JoystickFromInstanceID(e.jbutton.which));
                    int b=e.jbutton.button;
                    if(name&&!strcmp(name,"muOS-Keys")){
                        // Same physical inputs as Modern when no SDL controller mapping is present.
                        switch(b){
                            case 2:key="back";break; case 3:key="ok";break;
                            case 4:case 5:key="tip";break;
                            case 6:case 8:key="undo";break;
                            case 7:case 9:key="redo";break;
                            case 10:key="select";break;case 11:case 12:key="menu";break;
                            default:break;
                        }
                    }
                    else key=button(b);
                    up=e.type==SDL_JOYBUTTONUP;
                }break;
            case SDL_JOYHATMOTION:
                if(!SDL_GameControllerFromInstanceID(e.jhat.which)){
                    int v=e.jhat.value;held="";
                    key=v&SDL_HAT_UP?"up":v&SDL_HAT_DOWN?"down":v&SDL_HAT_LEFT?"left":v&SDL_HAT_RIGHT?"right":"";
                }break;
            case SDL_JOYAXISMOTION:case SDL_CONTROLLERAXISMOTION:{
                int raw=e.type==SDL_JOYAXISMOTION;
                if(raw&&SDL_GameControllerFromInstanceID(e.jaxis.which))break;
                int a=raw?e.jaxis.axis:e.caxis.axis,v=raw?e.jaxis.value:e.caxis.value;
                if(!raw&&(a==SDL_CONTROLLER_AXIS_TRIGGERLEFT||a==SDL_CONTROLLER_AXIS_TRIGGERRIGHT)){
                    // L2/R2 can emit a stream of values during one press.
                    int down=v>14000?1:v<6500?0:state[a];
                    if(down==state[a])break;
                    state[a]=down;
                    key=a==SDL_CONTROLLER_AXIS_TRIGGERLEFT?"undo":"redo";
                    up=!down;break;
                }
                if(a>1)break;
                int d=v>17200?1:v< -17200?-1:abs(v)<9500?0:state[a];
                if(d==state[a])break;
                if(!d){held="";state[a]=0;break;}
                state[a]=d;key=a?(d>0?"down":"up"):(d>0?"right":"left");
                break;}
            }
            if(up){if(!strcmp(key,held))held="";key="";}
            if(*key){
                if(direction(key)){held=key;repeat=SDL_GetTicks()+295;}
                break;
            }
            if(delay==0||e.type==SDL_WINDOWEVENT)break;
        }
    }
}

int main(int argc,char **argv) {
    if(!SDL_GetHint(SDL_HINT_GAMECONTROLLERCONFIG_FILE))
        SDL_SetHint(SDL_HINT_GAMECONTROLLERCONFIG_FILE,"/usr/lib/gamecontrollerdb.txt");
    if(argc==2 && !strcmp(argv[1],"--controllers")){
        if(SDL_Init(SDL_INIT_GAMECONTROLLER))goto fail;
        for(int i=0;i<SDL_NumJoysticks();i++){
            SDL_GameController *controller=SDL_GameControllerOpen(i);
            if(controller){
                char *mapping=SDL_GameControllerMapping(controller);
                if(mapping)puts(mapping);
                SDL_free(mapping);SDL_GameControllerClose(controller);
            }
        }
        SDL_Quit();return 0;
    }
    testing=argc>=2 && (!strcmp(argv[1],"--check")||!strcmp(argv[1],"--test"));
    if(testing){
        SDL_setenv("SDL_VIDEODRIVER","dummy",1);
        SDL_setenv("SDL_AUDIODRIVER","dummy",1);
        savePath=getenv("XIANGQI_TEST_SAVE");
    }
    if(SDL_Init(testing?SDL_INIT_TIMER:(SDL_INIT_VIDEO|SDL_INIT_GAMECONTROLLER)))goto fail;
    SDL_Window *win=NULL;
    SDL_Surface *offscreen=NULL;
    SDL_SetHint(SDL_HINT_RENDER_SCALE_QUALITY,"linear");
    if(testing){
        offscreen=SDL_CreateRGBSurfaceWithFormat(0,640,480,32,SDL_PIXELFORMAT_ARGB8888);
        if(!offscreen)goto fail;
        screen=SDL_CreateSoftwareRenderer(offscreen);
    }else{
        win=SDL_CreateWindow("Xiangqi",SDL_WINDOWPOS_CENTERED,SDL_WINDOWPOS_CENTERED,640,480,SDL_WINDOW_FULLSCREEN_DESKTOP);
        if(!win)goto fail;
        SDL_ShowCursor(SDL_DISABLE);
        screen=SDL_CreateRenderer(win,-1,0);
    }
    if(!screen)goto fail;
    SDL_RenderSetLogicalSize(screen,640,480);
    SDL_SetRenderDrawBlendMode(screen,SDL_BLENDMODE_BLEND);
    size_t size;
    unsigned char *pixels=SDL_LoadFile("atlas.rgba",&size);
    const int stride=1536*4;
    if(!pixels||size%stride||size>stride*2048){fprintf(stderr,"Invalid graphics\n");return 1;}
    atlas=SDL_CreateTexture(screen,SDL_PIXELFORMAT_RGBA32,SDL_TEXTUREACCESS_STATIC,1536,(int)(size/stride));
    if(!atlas||SDL_UpdateTexture(atlas,NULL,pixels,stride))goto fail;
    SDL_free(pixels);SDL_SetTextureBlendMode(atlas,SDL_BLENDMODE_BLEND);
    srand((unsigned)SDL_GetPerformanceCounter());
    openSound();
    JSRuntime *engine=JS_NewRuntime();
    JS_SetMemoryLimit(engine,64*1024*1024);JS_SetMaxStackSize(engine,1024*1024);
    JSContext *ctx=JS_NewContext(engine);
    JSValue global=JS_GetGlobalObject(ctx);
    #define EXPOSE(name,fn,n) JS_SetPropertyStr(ctx,global,name,JS_NewCFunction(ctx,fn,name,n))
    EXPOSE("search",search,2);
    EXPOSE("blit",sprite,10);EXPOSE("fill",rectangle,6);EXPOSE("clock",now,0);
    EXPOSE("sfx",sound,1);EXPOSE("persist",save,1);EXPOSE("identity",identity,0);
    EXPOSE("request",request,3);EXPOSE("poll",poll,0);
    JSValue previous=readGame(ctx);
    if(JS_IsException(previous)){report(ctx);return 1;}
    JS_SetPropertyStr(ctx,global,"saved",previous);
    JS_SetPropertyStr(ctx,global,"saveBlocked",JS_NewBool(ctx,saveBlocked));
    char *file=SDL_LoadFile("game.js",&size);if(!file)goto fail;
    JSValue result=JS_Eval(ctx,file,size,"game.js",JS_EVAL_TYPE_GLOBAL);
    SDL_free(file);
    if(JS_IsException(result)){report(ctx);return 1;}
    JS_FreeValue(ctx,result);
    JSValue frame=JS_GetPropertyStr(ctx,global,"frame");
    int status=0;
    if(testing) {
        int delay=runJS(ctx,frame,"");
        for(int i=2;i<argc && delay>=0;i++){
            const char *k=argv[i];
            if(k[0]=='+'){simulated+=atoi(k+1);k="";}
            if(k[0]=='@'){SDL_Delay(atoi(k+1));simulated+=atoi(k+1);k="";}
            delay=runJS(ctx,frame,k);
        }
        status=delay==-2;
        if(!status){
            JSValue info=JS_GetPropertyStr(ctx,global,"summary");
            const char *s=JS_ToCString(ctx,info);
            puts(s);JS_FreeCString(ctx,s);JS_FreeValue(ctx,info);
            char *path=getenv("XIANGQI_BMP");
            if(path && path[0]){
                SDL_Surface *surf=SDL_CreateRGBSurfaceWithFormat(0,640,480,32,SDL_PIXELFORMAT_ARGB8888);
                if(!surf||SDL_RenderReadPixels(screen,NULL,surf->format->format,surf->pixels,surf->pitch)||SDL_SaveBMP(surf,path))goto fail;
                SDL_FreeSurface(surf);
            }
        }
    } else status=loop(ctx,frame);
    netClose();
    JS_FreeValue(ctx,frame);JS_FreeValue(ctx,global);
    JS_FreeContext(ctx);JS_FreeRuntime(engine);
    if(device)SDL_CloseAudioDevice(device);
    SDL_free(pcm);SDL_DestroyTexture(atlas);SDL_DestroyRenderer(screen);
    if(win)SDL_DestroyWindow(win);if(offscreen)SDL_FreeSurface(offscreen);SDL_Quit();return status;
fail:
    fprintf(stderr,"Xiangqi: %s\n",SDL_GetError());return 1;
}
