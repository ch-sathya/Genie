FROM scratch
ADD --checksum=sha256:777b4bb7ddd10bdcc8a1aa398d37d05e91e866e7586f9cff3fca2f72b8153033 --chmod=0555 https://github.com/google/osv-scanner/releases/download/v2.3.3/osv-scanner_linux_amd64 /osv-scanner
ENTRYPOINT ["/osv-scanner"]
