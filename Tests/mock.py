"""A loopback-only mock for checking OpenAI-compatible request formatting."""
import json,sys
from http.server import BaseHTTPRequestHandler, HTTPServer

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert self.path=='/v1/chat/completions'
        assert body['messages'][0]['role']=='system' and body['messages'][-1]['content']=='{}'
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps({'choices':[{'message':{'content':'{"ok":true}'}}]}).encode())

server=HTTPServer(('127.0.0.1',0),Handler)
with open(sys.argv[1],'w') as f:
    f.write(str(server.server_port))
server.handle_request()
